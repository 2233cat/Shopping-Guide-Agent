'use client';

import { ProductRecommendation } from '@/lib/types';
import ProductCard from './ProductCard';

// ============================================================
// 兜底展示 — 热门推荐 + 转人工入口
// ============================================================

interface FallbackDisplayProps {
  products: ProductRecommendation[];
  confidence: number;
  onTransferToHuman: () => void;
  onRetry: () => void;
}

export default function FallbackDisplay({
  products,
  confidence,
  onTransferToHuman,
  onRetry,
}: FallbackDisplayProps) {
  return (
    <div className="message-enter space-y-4">
      {/* 提示横幅 */}
      <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4">
        <div className="flex items-start gap-3">
          <span className="text-2xl">⚠️</span>
          <div className="flex-1">
            <h4 className="font-semibold text-amber-800 dark:text-amber-200 text-sm">
              推荐置信度较低 ({confidence}%)
            </h4>
            <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
              根据当前信息我还不太确定什么最适合你。以下是当前热销商品，或者你可以转接人工导购获得更精准的帮助。
            </p>
          </div>
        </div>
      </div>

      {/* 热门推荐标签 */}
      <div className="flex items-center gap-2">
        <span className="text-lg">🔥</span>
        <span className="font-semibold text-slate-700 dark:text-slate-300 text-sm">热销推荐</span>
        <div className="flex-1 h-px bg-gradient-to-r from-amber-300 to-transparent" />
      </div>

      {/* 商品列表 */}
      <div className="space-y-3">
        {products.slice(0, 5).map((rec) => (
          <ProductCard key={rec.product.id} recommendation={rec} rank={rec.rank} />
        ))}
      </div>

      {/* 操作按钮 */}
      <div className="flex gap-3 pt-2">
        <button
          onClick={onTransferToHuman}
          className="flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-medium hover:from-amber-600 hover:to-orange-600 transition-all shadow-sm hover:shadow-md active:scale-[0.98]"
        >
          🧑‍💼 转人工导购
        </button>
        <button
          onClick={onRetry}
          className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-400 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-[0.98]"
        >
          🔄 重新描述需求
        </button>
      </div>
    </div>
  );
}
