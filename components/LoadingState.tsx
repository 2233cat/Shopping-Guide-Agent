'use client';

import { useState, useEffect } from 'react';
import { COT_THINKING_STEPS } from '@/lib/templates';

// ============================================================
// CoT思考中状态 — 动态轮换提示文本
// ============================================================

interface LoadingStateProps {
  visible: boolean;
}

export default function LoadingState({ visible }: LoadingStateProps) {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (!visible) {
      setStepIndex(0);
      return;
    }

    let cancelled = false;
    let currentIndex = 0;

    const runSteps = async () => {
      for (let i = 0; i < COT_THINKING_STEPS.length; i++) {
        if (cancelled) return;
        setStepIndex(i);
        await new Promise((resolve) => setTimeout(resolve, COT_THINKING_STEPS[i].duration));
      }
    };

    runSteps();

    return () => {
      cancelled = true;
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="flex items-center gap-3 px-4 py-3 message-enter">
      {/* 动画图标 */}
      <div className="relative w-9 h-9 flex-shrink-0">
        <div className="absolute inset-0 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 glow-pulse" />
        <div className="absolute inset-0 flex items-center justify-center">
          <svg className="w-5 h-5 text-white animate-spin" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="50" strokeLinecap="round" className="opacity-30" />
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="50" strokeDashoffset="25" strokeLinecap="round" />
          </svg>
        </div>
      </div>

      {/* 文本 */}
      <div className="flex-1 min-w-0">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {COT_THINKING_STEPS[stepIndex]?.text || '正在分析...'}
        </p>
        {/* 进度条 */}
        <div className="mt-1.5 h-1 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden max-w-[200px]">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-500"
            style={{ width: `${((stepIndex + 1) / COT_THINKING_STEPS.length) * 100}%` }}
          />
        </div>
      </div>
    </div>
  );
}
