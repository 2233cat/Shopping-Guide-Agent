import { NextRequest, NextResponse } from 'next/server';
import { recognizeIntent, recognizeIntentWithLLM } from '@/lib/intent-recognition';
import { runCoT, estimateTokens } from '@/lib/cot-engine';
import { SessionState, ChatResponse, IntentResult, UserIntent, TokenUsage, CoTResult } from '@/lib/types';
import { RESULT_INTRO_TEMPLATES, FALLBACK_INTRO_TEMPLATES, NOT_FOUND_TEMPLATES, fillTemplate, getRandomTemplate } from '@/lib/templates';
import { getProductSource } from '@/lib/product-source';
import { isDeepSeekConfigured, LlmUsageAccumulator } from '@/lib/deepseek';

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

/** 创建一个 Token 用量累加器 */
function createUsage(): LlmUsageAccumulator {
  return { promptTokens: 0, completionTokens: 0 };
}

/** 意图识别: LLM 优先，失败或无 Key 时回退到关键词规则 */
async function resolveIntent(
  message: string,
  existingIntent?: UserIntent,
  usage?: LlmUsageAccumulator
): Promise<IntentResult> {
  if (isDeepSeekConfigured()) {
    try {
      return await recognizeIntentWithLLM(message, existingIntent, usage);
    } catch (error) {
      console.warn('[Intent] DeepSeek 调用失败，回退到关键词规则:', error);
    }
  }
  return recognizeIntent(message, existingIntent);
}

/** 将 LLM 真实 token 用量覆盖到预估结果上 */
function applyRealUsage(
  tokenUsage: TokenUsage,
  intentUsage: LlmUsageAccumulator,
  reasonUsage: LlmUsageAccumulator
): TokenUsage {
  const intentTokens = intentUsage.promptTokens + intentUsage.completionTokens;
  const reasonTokens = reasonUsage.promptTokens + reasonUsage.completionTokens;
  if (intentTokens > 0) tokenUsage.intentRecognition = intentTokens;
  if (reasonTokens > 0) tokenUsage.reasonGeneration = reasonTokens;
  if (intentTokens > 0 || reasonTokens > 0) {
    tokenUsage.templateSaved = 0; // 使用 LLM 时不走模板，无“模板节省”
  }
  tokenUsage.total =
    tokenUsage.intentRecognition + tokenUsage.cotReasoning + tokenUsage.reasonGeneration;
  return tokenUsage;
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

    // 每次请求独立的 Token 用量累加器 (意图 / 理由)
    const intentUsage = createUsage();
    const reasonUsage = createUsage();

    // 路由: 根据当前会话状态处理
    let response: ChatResponse;

    switch (session.currentStep) {
      case 'welcome':
        response = await handleFirstMessage(message, session, intentUsage, reasonUsage);
        break;
      case 'clarifying':
        response = await handleClarificationAnswer(message, session, intentUsage, reasonUsage);
        break;
      default:
        response = await handleFirstMessage(message, session, intentUsage, reasonUsage);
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

/**
 * 组装推荐结果的开场白。
 *
 * 三种情况分开处理，别混成一个模板:
 * - notFound: 用户点名的商品词在库里没有 → 如实说没有，不降级凑数
 * - 有推荐: 走场景模板
 * - 空推荐但又没标 notFound: 用 fallbackIntro (调用方传入的固定文案)
 */
function buildResultIntro(
  cotResult: CoTResult,
  scenario: string,
  fallbackIntro?: string
): string {
  if (cotResult.notFound) {
    return fillTemplate(getRandomTemplate(NOT_FOUND_TEMPLATES), {
      term: cotResult.notFound.term,
    });
  }
  if (cotResult.recommendations.length === 0 && fallbackIntro) {
    return fallbackIntro;
  }
  const template = getRandomTemplate(
    RESULT_INTRO_TEMPLATES[scenario] || RESULT_INTRO_TEMPLATES.gift
  );
  return fillTemplate(template, { count: cotResult.recommendations.length });
}

// ============================================================
// 处理首次消息 (或新查询) — async
// ============================================================
async function handleFirstMessage(
  message: string,
  session: SessionState,
  intentUsage: LlmUsageAccumulator,
  reasonUsage: LlmUsageAccumulator
): Promise<ChatResponse> {
  const intentResult = await resolveIntent(message, undefined, intentUsage);

  switch (intentResult.nextAction) {
    case 'cot': {
      const cotResult = await runCoT(intentResult.intent, reasonUsage);
      const tokenUsage = applyRealUsage(
        estimateTokens(intentResult.intent, cotResult),
        intentUsage,
        reasonUsage
      );

      const intro = buildResultIntro(cotResult, intentResult.intent.scenario);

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
        tokenUsage: applyRealUsage(
          {
            intentRecognition: 150,
            cotReasoning: 0,
            reasonGeneration: 0,
            total: 150,
            templateSaved: 200,
          },
          intentUsage,
          reasonUsage
        ),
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
        tokenUsage: applyRealUsage(
          {
            intentRecognition: 100,
            cotReasoning: 150,
            reasonGeneration: 150,
            total: 400,
            templateSaved: 250,
          },
          intentUsage,
          reasonUsage
        ),
      };
    }
  }
}

// ============================================================
// 处理追问回答 — async
// ============================================================
async function handleClarificationAnswer(
  message: string,
  session: SessionState,
  intentUsage: LlmUsageAccumulator,
  reasonUsage: LlmUsageAccumulator
): Promise<ChatResponse> {
  if (!session.intent) {
    session.currentStep = 'welcome';
    return handleFirstMessage(message, session, intentUsage, reasonUsage);
  }

  session.clarificationRound++;

  const intentResult = await resolveIntent(message, session.intent, intentUsage);

  switch (intentResult.nextAction) {
    case 'cot': {
      const cotResult = await runCoT(intentResult.intent, reasonUsage);
      const tokenUsage = applyRealUsage(
        estimateTokens(intentResult.intent, cotResult),
        intentUsage,
        reasonUsage
      );

      const intro = buildResultIntro(cotResult, intentResult.intent.scenario);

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
        const cotResult = await runCoT(intentResult.intent, reasonUsage);
        const tokenUsage = applyRealUsage(
          estimateTokens(intentResult.intent, cotResult),
          intentUsage,
          reasonUsage
        );
        session.currentStep = 'result';

        const intro = buildResultIntro(
          cotResult,
          intentResult.intent.scenario,
          '好的，我已经了解了你的需求！以下是根据现有信息为你推荐的Top商品 👇'
        );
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
        tokenUsage: applyRealUsage(
          {
            intentRecognition: 120,
            cotReasoning: 0,
            reasonGeneration: 0,
            total: 120,
            templateSaved: 180,
          },
          intentUsage,
          reasonUsage
        ),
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
        tokenUsage: applyRealUsage(
          {
            intentRecognition: 100,
            cotReasoning: 150,
            reasonGeneration: 150,
            total: 400,
            templateSaved: 300,
          },
          intentUsage,
          reasonUsage
        ),
      };
    }
  }
}
