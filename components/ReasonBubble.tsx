'use client';

import { Reason } from '@/lib/types';
import { useState, useEffect, useCallback } from 'react';

// ============================================================
// 推荐理由气泡组件 — 支持3条理由自动轮播 + 手动切换
// ============================================================

interface ReasonBubbleProps {
  reasons: Reason[];
  autoPlay?: boolean;
}

export default function ReasonBubble({ reasons, autoPlay = true }: ReasonBubbleProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const goTo = useCallback((index: number) => {
    setActiveIndex(index);
    setIsPaused(true);
    // 3秒后恢复自动播放
    setTimeout(() => setIsPaused(false), 3000);
  }, []);

  // 自动轮播
  useEffect(() => {
    if (!autoPlay || isPaused || reasons.length <= 1) return;

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % reasons.length);
    }, 3000);

    return () => clearInterval(timer);
  }, [autoPlay, isPaused, reasons.length]);

  if (!reasons || reasons.length === 0) return null;

  const current = reasons[activeIndex];

  const typeStyles: Record<string, string> = {
    summary: 'border-l-emerald-500 bg-emerald-50 dark:bg-emerald-950/30',
    comparison: 'border-l-blue-500 bg-blue-50 dark:bg-blue-950/30',
    avoidance: 'border-l-amber-500 bg-amber-50 dark:bg-amber-950/30',
  };

  return (
    <div className="mt-2">
      {/* 理由内容 */}
      <div
        className={`border-l-4 rounded-r-lg p-2.5 text-sm leading-relaxed transition-all duration-300 ${typeStyles[current.type] || typeStyles.summary}`}
      >
        <span className="mr-1.5">{current.emoji}</span>
        <span
          className="text-slate-700 dark:text-slate-300"
          dangerouslySetInnerHTML={{ __html: parseMarkdownBold(current.text) }}
        />
      </div>

      {/* 切换指示器 */}
      {reasons.length > 1 && (
        <div className="flex items-center gap-1.5 mt-1.5 px-1">
          {reasons.map((reason, i) => (
            <button
              key={i}
              onClick={() => goTo(i)}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i === activeIndex
                  ? 'w-5 bg-indigo-500'
                  : 'w-1.5 bg-slate-300 dark:bg-slate-600 hover:bg-slate-400'
              }`}
              title={reason.type === 'summary' ? '总结型' : reason.type === 'comparison' ? '对比型' : '避坑型'}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** 简易Markdown加粗解析 */
function parseMarkdownBold(text: string): string {
  return text.replace(/\*\*(.*?)\*\*/g, '<strong class="font-semibold text-slate-900 dark:text-white">$1</strong>');
}
