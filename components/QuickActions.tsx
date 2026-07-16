'use client';

import { QuickAction } from '@/lib/types';

// ============================================================
// 快捷操作按钮组 — 欢迎界面及追问选项
// ============================================================

interface QuickActionsProps {
  actions: QuickAction[];
  onSelect: (action: QuickAction) => void;
  disabled?: boolean;
}

export default function QuickActions({ actions, onSelect, disabled = false }: QuickActionsProps) {
  if (!actions || actions.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 mt-2 message-enter">
      {actions.map((action) => (
        <button
          key={action.id}
          onClick={() => onSelect(action)}
          disabled={disabled}
          className={`px-4 py-2 rounded-full text-sm font-medium transition-all duration-200
            border-2 border-indigo-200 dark:border-indigo-800
            bg-white dark:bg-slate-800
            text-indigo-600 dark:text-indigo-300
            hover:bg-indigo-50 dark:hover:bg-indigo-950/50
            hover:border-indigo-400 dark:hover:border-indigo-600
            hover:shadow-md hover:-translate-y-0.5
            active:scale-[0.96] active:shadow-sm
            disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:shadow-none disabled:hover:translate-y-0
          `}
        >
          {action.icon && <span className="mr-1.5">{action.icon}</span>}
          {action.label}
        </button>
      ))}
    </div>
  );
}
