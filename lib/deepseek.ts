// ============================================================
// DeepSeek 客户端 (OpenAI 兼容 API)
// 参考: https://api-docs.deepseek.com/
// 使用原生 fetch，零额外依赖；失败时抛异常由上层回退到规则实现
// ============================================================

export interface DeepSeekMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface DeepSeekOptions {
  /** 启用 JSON 输出模式 */
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
}

export interface DeepSeekUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface DeepSeekResult {
  content: string;
  usage: DeepSeekUsage;
}

/** 请求级 Token 用量累加器 (用于把真实 usage 汇总进 tokenUsage) */
export interface LlmUsageAccumulator {
  promptTokens: number;
  completionTokens: number;
}

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_MODEL = 'deepseek-chat';

/** 是否已配置 DeepSeek API Key */
export function isDeepSeekConfigured(): boolean {
  return !!process.env.DEEPSEEK_API_KEY;
}

function getBaseUrl(): string {
  return (process.env.DEEPSEEK_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

function getModel(): string {
  return process.env.DEEPSEEK_MODEL || DEFAULT_MODEL;
}

/**
 * 调用 DeepSeek Chat Completions
 * 失败 (无 Key / 网络 / 非 2xx) 时抛异常，由上层 catch 回退
 */
export async function deepseekChat(
  messages: DeepSeekMessage[],
  opts: DeepSeekOptions = {}
): Promise<DeepSeekResult> {
  if (!isDeepSeekConfigured()) {
    throw new Error('DEEPSEEK_API_KEY 未配置');
  }

  const body: Record<string, unknown> = {
    model: getModel(),
    messages,
    temperature: opts.temperature ?? 0.3,
    stream: false,
  };
  if (opts.maxTokens) body.max_tokens = opts.maxTokens;
  if (opts.json) body.response_format = { type: 'json_object' };

  const resp = await fetch(`${getBaseUrl()}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`DeepSeek API ${resp.status}: ${text.slice(0, 200)}`);
  }

  const data = await resp.json();
  const content: string = data?.choices?.[0]?.message?.content ?? '';
  const u = data?.usage ?? {};

  return {
    content,
    usage: {
      promptTokens: u.prompt_tokens || 0,
      completionTokens: u.completion_tokens || 0,
      totalTokens: u.total_tokens || 0,
    },
  };
}

/** 从模型输出中提取 JSON 字符串 (剥离 markdown 代码块等多余内容) */
function extractJson(text: string): string {
  const cleaned = text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();

  const firstBrace = cleaned.indexOf('{');
  const firstBracket = cleaned.indexOf('[');
  let start = -1;
  let endChar = '}';

  if (firstBrace === -1 && firstBracket === -1) {
    throw new Error('模型输出中未找到 JSON');
  }
  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    start = firstBrace;
    endChar = '}';
  } else {
    start = firstBracket;
    endChar = ']';
  }

  const end = cleaned.lastIndexOf(endChar);
  return cleaned.slice(start, end + 1);
}

/**
 * 便捷方法: 调用 DeepSeek 并解析为 JSON 对象
 * @param acc 可选，传入后会把本次调用的真实 token 用量累加进去
 */
export async function deepseekJson<T>(
  messages: DeepSeekMessage[],
  opts: DeepSeekOptions = {},
  acc?: LlmUsageAccumulator
): Promise<T> {
  const { content, usage } = await deepseekChat(messages, { ...opts, json: true });
  if (acc) {
    acc.promptTokens += usage.promptTokens;
    acc.completionTokens += usage.completionTokens;
  }
  return JSON.parse(extractJson(content)) as T;
}
