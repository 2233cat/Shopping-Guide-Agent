'use client';

import { ChatMessage } from '@/lib/types';
import ProductCard from './ProductCard';
import FallbackDisplay from './FallbackDisplay';
import QuickActions from './QuickActions';

// ============================================================
// 消息气泡组件 — 用户消息/Bot消息/系统消息
// ============================================================

interface MessageBubbleProps {
  message: ChatMessage;
  onQuickAction: (label: string) => void;
  onTransferToHuman: () => void;
  onRetry: () => void;
}

export default function MessageBubble({
  message,
  onQuickAction,
  onTransferToHuman,
  onRetry,
}: MessageBubbleProps) {
  const isUser = message.type === 'user';
  const isBot = message.type === 'bot';
  const isWelcome = message.type === 'welcome';

  // 用户消息
  if (isUser) {
    return (
      <div className="flex justify-end message-enter">
        <div className="message-bubble max-w-[80%] sm:max-w-[70%]">
          <div className="px-4 py-2.5 rounded-2xl rounded-br-md bg-indigo-500 text-white shadow-sm">
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
          </div>
          <p className="text-[10px] text-slate-400 text-right mt-1 mr-1">
            {formatTime(message.timestamp)}
          </p>
        </div>
      </div>
    );
  }

  // 欢迎消息 / Bot消息
  return (
    <div className="flex gap-3 message-enter">
      {/* 头像 */}
      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white text-sm font-bold shadow-sm">
        {isWelcome ? '👋' : '🤖'}
      </div>

      {/* 气泡内容 */}
      <div className="flex-1 min-w-0 max-w-[90%] sm:max-w-[80%]">
        {/* 文本 */}
        <div className="px-4 py-2.5 rounded-2xl rounded-bl-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm">
          <div
            className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap"
            dangerouslySetInnerHTML={{
              __html: parseMarkdown(message.content),
            }}
          />

          {/* 快捷操作按钮 */}
          {message.payload?.quickActions && (
            <QuickActions
              actions={message.payload.quickActions}
              onSelect={(action) => onQuickAction(action.label)}
            />
          )}
        </div>

        {/* 商品推荐卡片 (非兜底) */}
        {message.payload?.recommendations &&
          !message.payload?.isFallback &&
          message.payload.recommendations.length > 0 && (
            <div className="mt-3 space-y-3">
              {/* CoT推理摘要 */}
              {message.payload.cotTrace && (
                <details className="group mb-3">
                  <summary className="text-xs text-slate-500 dark:text-slate-400 cursor-pointer hover:text-indigo-500 transition-colors inline-flex items-center gap-1">
                    <span>🧠 查看推理过程</span>
                    <svg className="w-3 h-3 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </summary>
                  <div className="mt-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5">
                    {message.payload.cotTrace.map((step) => (
                      <div key={step.step} className="flex items-start gap-2 text-xs">
                        <span className="flex-shrink-0 w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-[10px]">
                          {step.step}
                        </span>
                        <div>
                          <span className="font-medium text-slate-700 dark:text-slate-300">{step.name}</span>
                          <span className="text-slate-500 dark:text-slate-400"> — {step.details}</span>
                          <span className="text-slate-400 ml-1">({step.duration}ms)</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {message.payload.recommendations.map((rec) => (
                <ProductCard
                  key={rec.product.id}
                  recommendation={rec}
                  rank={rec.rank}
                />
              ))}
            </div>
          )}

        {/* 兜底展示 */}
        {message.payload?.isFallback && message.payload?.fallbackProducts && (
          <div className="mt-3">
            <FallbackDisplay
              products={message.payload.fallbackProducts}
              confidence={message.payload.confidence || 0}
              onTransferToHuman={onTransferToHuman}
              onRetry={onRetry}
            />
          </div>
        )}

        {/* 时间戳 */}
        <p className="text-[10px] text-slate-400 mt-1 ml-1">
          {formatTime(message.timestamp)}
        </p>
      </div>
    </div>
  );
}

/** 格式化时间 */
function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now.getTime() - date.getTime();

  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;

  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

/** 简易Markdown渲染 */
function parseMarkdown(text: string): string {
  return text
    // 加粗
    .replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-slate-900 dark:text-white">$1</strong>')
    // 链接
    .replace(/\[(.*?)\]\((.*?)\)/g, '<a href="$2" class="text-indigo-500 underline" target="_blank">$1</a>')
    // 换行
    .replace(/\n/g, '<br/>');
}
