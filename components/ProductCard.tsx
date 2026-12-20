'use client';

import { useState } from 'react';
import { ProductRecommendation } from '@/lib/types';
import ReasonBubble from './ReasonBubble';

// ============================================================
// 商品卡片组件 — 嵌入Bot消息中展示推荐商品
// ============================================================

interface ProductCardProps {
  recommendation: ProductRecommendation;
  rank: number;
}

/** 判断 image 字段是真实图片 URL 还是 emoji 占位符 */
function isImageUrl(image: string): boolean {
  return /^https?:\/\//i.test(image);
}

export default function ProductCard({ recommendation, rank }: ProductCardProps) {
  const { product, totalScore, reasons, weightBreakdown } = recommendation;
  // 真实图片可能因防盗链/下架加载失败，失败后回退到 emoji 占位
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = isImageUrl(product.image) && !imageFailed;

  // 排名徽章颜色
  const rankColors: Record<number, string> = {
    1: 'bg-gradient-to-br from-yellow-400 to-amber-500 text-white shadow-yellow-200',
    2: 'bg-gradient-to-br from-slate-300 to-slate-400 text-white shadow-slate-200',
    3: 'bg-gradient-to-br from-amber-600 to-orange-700 text-white shadow-amber-200',
  };

  // 得分柱状图
  const topWeights = weightBreakdown
    .filter((w) => w.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5);

  return (
    <div className="group relative bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden shadow-sm hover:shadow-md transition-all duration-300">
      {/* 排名角标 */}
      <div
        className={`absolute top-3 left-3 w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold z-10 ${rankColors[rank] || rankColors[3]}`}
      >
        {rank}
      </div>

      {/* 卡片主体 */}
      <div className="flex flex-col sm:flex-row">
        {/* 商品图 (真实图片 URL 直接渲染，否则用 emoji 占位) */}
        <div className="relative sm:w-40 h-36 sm:h-auto bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-700 dark:to-slate-600 flex items-center justify-center overflow-hidden">
          {showImage ? (
            // 用原生 img 而非 next/image: 京东图片域名多变，避免维护 remotePatterns 白名单
            <img
              src={product.image}
              alt={product.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <span className="text-5xl">{product.image}</span>
          )}
        </div>

        {/* 商品信息 */}
        <div className="flex-1 p-4 min-w-0">
          {/* 标题行 */}
          <div className="flex items-start justify-between gap-2 mb-1">
            <h4 className="font-semibold text-slate-900 dark:text-white text-sm leading-snug line-clamp-2">
              {product.name}
            </h4>
          </div>

          {/* 品牌标签 */}
          <div className="flex items-center gap-2 mb-2">
            <span className="inline-block px-2 py-0.5 text-xs rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-medium">
              {product.brand}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              ⭐ {product.rating} | 📦 {formatSales(product.salesCount)}
            </span>
          </div>

          {/* 规格标签 */}
          <div className="flex flex-wrap gap-1 mb-2">
            {product.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400"
              >
                {tag}
              </span>
            ))}
          </div>

          {/* 价格 */}
          <div className="flex items-baseline gap-2 mb-2">
            <span className="text-lg font-bold text-red-500 dark:text-red-400">
              ¥{product.price}
            </span>
            {product.originalPrice > product.price && (
              <span className="text-xs text-slate-400 line-through">
                ¥{product.originalPrice}
              </span>
            )}
            {product.originalPrice > product.price && (
              <span className="text-xs text-red-500 font-medium">
                {Math.round((1 - product.price / product.originalPrice) * 100)}% OFF
              </span>
            )}
          </div>

          {/* 得分柱状图 */}
          <div className="flex items-end gap-1 h-10 mb-3">
            {topWeights.map((w) => {
              const dimNames: Record<string, string> = {
                aesthetics: '颜值', reputation: '口碑', practicality: '实用',
                performance: '性能', brandValue: '品牌', afterSales: '售后', price: '价格',
              };
              const pct = Math.min(100, (w.weightedScore / 3) * 100);
              return (
                <div key={w.dimension} className="flex-1 flex flex-col items-center gap-0.5">
                  <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-sm h-8 relative">
                    <div
                      className="absolute bottom-0 w-full rounded-sm bg-gradient-to-t from-indigo-500 to-indigo-400 transition-all duration-500"
                      style={{ height: `${pct}%`, minHeight: pct > 0 ? '2px' : '0' }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {dimNames[w.dimension] || w.dimension}
                  </span>
                </div>
              );
            })}
          </div>

          {/* 总体匹配分 */}
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">匹配度</span>
            <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden max-w-[120px]">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 rounded-full transition-all duration-700"
                style={{ width: `${Math.min(100, totalScore * 10)}%` }}
              />
            </div>
            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              {Math.round(totalScore * 10)}%
            </span>
          </div>

          {/* 推荐理由轮播 */}
          <ReasonBubble reasons={reasons} />

          {/* 真实商品跳转 (京东联盟推广链接，Mock 数据无此字段) */}
          {product.jdUrl && (
            <a
              href={product.jdUrl}
              target="_blank"
              rel="noopener noreferrer nofollow sponsored"
              className="mt-3 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-600 text-white text-xs font-medium transition-colors"
            >
              去看看 →
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** 格式化销量 */
function formatSales(count: number): string {
  if (count >= 10000) return `${(count / 10000).toFixed(1)}万`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return String(count);
}
