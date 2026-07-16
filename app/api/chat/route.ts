import { NextRequest, NextResponse } from 'next/server';
import { recognizeIntent } from '@/lib/intent-recognition';
import { runCoT, estimateTokens } from '@/lib/cot-engine';
import { SessionState, ChatResponse } from '@/lib/types';
import { RESULT_INTRO_TEMPLATES, FALLBACK_INTRO_TEMPLATES, fillTemplate, getRandomTemplate } from '@/lib/templates';
import { getProductSource } from '@/lib/product-source';

// ============================================================
// 会话存储 (生产环境应使用 Redis/DB)
// ============================================================
const sessionStore = new Map<string, SessionState>();

function getOrCreateSession(sessionId?: string): { session: SessionState; isNew: boolean } {
  if (sessionId && sessionStore.has(sessionId)) {
    return { session: sessionStore.get(sessionId)!, isNew: false };
  }

  const newId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const session: SessionState = {
    sessionId: newId,
    currentStep: 'welcome',
    clarificationRound: 0,
    maxClarificationRounds: 2,
  };

  sessionStore.set(newId, session);
  return { session, isNew: true };
}

// ============================================================
// POST /api/chat
// ============================================================
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { message, sessionId } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { error: '请输入有效的消息' },
        { status: 400 }
      );
    }

    const { session } = getOrCreateSession(sessionId);

    // 路由: 根据当前会话状态处理
    let response: ChatResponse;

    switch (session.currentStep) {
      case 'welcome':
        response = await handleFirstMessage(message, session);
        break;
      case 'clarifying':
        response = await handleClarificationAnswer(message, session);
        break;
      default:
        response = await handleFirstMessage(message, session);
    }

    // 更新会话存储
    sessionStore.set(response.session.sessionId, response.session);

    // 附加数据源信息
    const source = getProductSource();
    const enrichedResponse = {
      ...response,
      dataSource: source.name,
    };

    return NextResponse.json(enrichedResponse);
  } catch (error) {
    console.error('[Chat API] Error:', error);
    const errMsg = error instanceof Error ? error.message : '未知错误';
    return NextResponse.json(
      { error: `处理请求时出错: ${errMsg}`, type: 'error' },
      { status: 500 }
    );
  }
}

// ============================================================
// 处理首次消息 (或新查询) — async
// ============================================================
async function handleFirstMessage(message: string, session: SessionState): Promise<ChatResponse> {
  const intentResult = recognizeIntent(message);

  switch (intentResult.nextAction) {
    case 'cot': {
      const cotResult = await runCoT(intentResult.intent);
      const tokenUsage = estimateTokens(intentResult.intent, cotResult);

      const scenario = intentResult.intent.scenario;
      const template = getRandomTemplate(
        RESULT_INTRO_TEMPLATES[scenario] || RESULT_INTRO_TEMPLATES.gift
      );
      const intro = fillTemplate(template, {
        count: cotResult.recommendations.length,
      });

      session.intent = intentResult.intent;
      session.currentStep = 'result';

      return {
        type: 'result',
        message: intro,
        payload: {
          recommendations: cotResult.recommendations,
          cotTrace: cotResult.reasoningTrace,
          confidence: cotResult.confidence,
          isFallback: cotResult.fallbackTriggered,
        },
        session,
        tokenUsage,
      };
    }

    case 'clarify': {
      session.intent = intentResult.intent;
      session.currentStep = 'clarifying';
      session.clarificationRound = 0;

      return {
        type: 'question',
        message: intentResult.followUpQuestion || '我还需要了解更多信息…',
        payload: {
          quickActions: intentResult.followUpOptions?.map((opt, i) => ({
            id: `clarify_${i}`,
            label: opt,
            icon: '',
          })),
        },
        session,
        tokenUsage: {
          intentRecognition: 150,
          cotReasoning: 0,
          reasonGeneration: 0,
          total: 150,
          templateSaved: 200,
        },
      };
    }

    case 'fallback': {
      // 兜底也要拉取真实热门商品，不能只给按钮
      session.currentStep = 'fallback';
      const source = getProductSource();
      const hotProducts = await source.getHotProducts(
        intentResult.intent.scenario !== 'unknown' ? intentResult.intent.scenario : undefined,
        5
      );
      const fallbackRecs = hotProducts.map((p, i) => ({
        product: p,
        rank: i + 1,
        totalScore: 0,
        weightBreakdown: [],
        reasons: [{
          type: 'summary' as const,
          emoji: '📊',
          text: `热销爆款：${p.name}，${p.salesCount.toLocaleString()}人已购买`,
        }],
      }));

      return {
        type: 'fallback',
        message: intentResult.followUpQuestion || '抱歉我还不太确定你的需求，先看看大家都在买什么吧 👇',
        payload: {
          fallbackProducts: fallbackRecs,
          isFallback: true,
          confidence: intentResult.intent.confidence,
          quickActions: intentResult.followUpOptions?.map((opt, i) => ({
            id: `fallback_${i}`,
            label: opt,
            icon: '',
          })),
        },
        session,
        tokenUsage: {
          intentRecognition: 100,
          cotReasoning: 150,
          reasonGeneration: 150,
          total: 400,
          templateSaved: 250,
        },
      };
    }
  }
}

// ============================================================
// 处理追问回答 — async
// ============================================================
async function handleClarificationAnswer(
  message: string,
  session: SessionState
): Promise<ChatResponse> {
  if (!session.intent) {
    session.currentStep = 'welcome';
    return handleFirstMessage(message, session);
  }

  session.clarificationRound++;

  const intentResult = recognizeIntent(message, session.intent);

  switch (intentResult.nextAction) {
    case 'cot': {
      const cotResult = await runCoT(intentResult.intent);
      const tokenUsage = estimateTokens(intentResult.intent, cotResult);

      const scenario = intentResult.intent.scenario;
      const template = getRandomTemplate(
        RESULT_INTRO_TEMPLATES[scenario] || RESULT_INTRO_TEMPLATES.gift
      );
      const intro = fillTemplate(template, {
        count: cotResult.recommendations.length,
      });

      session.intent = intentResult.intent;
      session.currentStep = 'result';

      return {
        type: 'result',
        message: intro,
        payload: {
          recommendations: cotResult.recommendations,
          cotTrace: cotResult.reasoningTrace,
          confidence: cotResult.confidence,
          isFallback: cotResult.fallbackTriggered,
        },
        session,
        tokenUsage,
      };
    }

    case 'clarify': {
      session.intent = intentResult.intent;

      // 如果已达最大追问轮数, 强制进入CoT
      if (session.clarificationRound >= session.maxClarificationRounds) {
        const cotResult = await runCoT(intentResult.intent);
        const tokenUsage = estimateTokens(intentResult.intent, cotResult);
        session.currentStep = 'result';

        const intro = '好的，我已经了解了你的需求！以下是根据现有信息为你推荐的Top商品 👇';
        return {
          type: 'result',
          message: intro,
          payload: {
            recommendations: cotResult.recommendations,
            cotTrace: cotResult.reasoningTrace,
            confidence: cotResult.confidence,
            isFallback: cotResult.fallbackTriggered,
          },
          session,
          tokenUsage,
        };
      }

      return {
        type: 'question',
        message: intentResult.followUpQuestion || '再告诉我一点信息吧~',
        payload: {
          quickActions: intentResult.followUpOptions?.map((opt, i) => ({
            id: `clarify_${i}`,
            label: opt,
            icon: '',
          })),
        },
        session,
        tokenUsage: {
          intentRecognition: 120,
          cotReasoning: 0,
          reasonGeneration: 0,
          total: 120,
          templateSaved: 180,
        },
      };
    }

    case 'fallback': {
      session.currentStep = 'fallback';
      const source = getProductSource();
      const hotProducts = await source.getHotProducts(
        intentResult.intent.scenario !== 'unknown' ? intentResult.intent.scenario : undefined,
        5
      );
      const fallbackRecs = hotProducts.map((p, i) => ({
        product: p,
        rank: i + 1,
        totalScore: 0,
        weightBreakdown: [],
        reasons: [{
          type: 'summary' as const,
          emoji: '📊',
          text: `热销爆款：${p.name}，大家都在买`,
        }],
      }));

      return {
        type: 'fallback',
        message: getRandomTemplate(FALLBACK_INTRO_TEMPLATES),
        payload: {
          fallbackProducts: fallbackRecs,
          isFallback: true,
          confidence: intentResult.intent.confidence,
          quickActions: intentResult.followUpOptions?.map((opt, i) => ({
            id: `fallback_${i}`,
            label: opt,
            icon: '',
          })),
        },
        session,
        tokenUsage: {
          intentRecognition: 100,
          cotReasoning: 150,
          reasonGeneration: 150,
          total: 400,
          templateSaved: 300,
        },
      };
    }
  }
}
