'use client';

// ============================================================
// 打字指示器 — 三个跳动的圆点
// ============================================================

export default function TypingIndicator() {
  return (
    <div className="flex items-center gap-1.5 px-4 py-2">
      <div className="flex gap-1">
        <span className="typing-dot w-2 h-2 rounded-full bg-indigo-400 inline-block" />
        <span className="typing-dot w-2 h-2 rounded-full bg-indigo-400 inline-block" />
        <span className="typing-dot w-2 h-2 rounded-full bg-indigo-400 inline-block" />
      </div>
      <span className="text-xs text-slate-400 ml-1">AI正在思考</span>
    </div>
  );
}
