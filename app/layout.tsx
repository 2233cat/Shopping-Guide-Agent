import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '智能导购Agent - 你的AI购物助手',
  description: '基于CoT思维链的智能购物推荐系统，支持送礼推荐与3C比价两大场景',
  keywords: 'AI导购,智能推荐,购物助手,送礼推荐,比价',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-slate-50 dark:bg-slate-950">
        {children}
      </body>
    </html>
  );
}
