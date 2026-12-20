'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { ChatMessage, ChatResponse, SessionState, QuickAction, TokenUsage } from '@/lib/types';
import { WELCOME_TEMPLATES, COT_THINKING_STEPS } from '@/lib/templates';
import MessageBubble from './MessageBubble';
import TypingIndicator from './TypingIndicator';
import LoadingState from './LoadingState';

// ============================================================
// 对话交互界面 — 主容器组件
// ============================================================

export default function ChatInterface() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [session, setSession] = useState<SessionState | null>(null);
  const [showLoadingText, setShowLoadingText] = useState(false);
  const [tokenUsage, setTokenUsage] = useState<TokenUsage | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isInitialMount = useRef(true);

  // 初始化: 发送欢迎消息
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      const welcome = WELCOME_TEMPLATES.default;
      const welcomeMsg: ChatMessage = {
        id: 'welcome',
        type: 'welcome',
        content: welcome.message,
        timestamp: Date.now(),
        payload: { quickActions: welcome.quickActions },
      };
      setMessages([welcomeMsg]);
    }
  }, []);

  // 自动滚动到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // 自动聚焦输入框
  useEffect(() => {
    if (!isLoading) {
      inputRef.current?.focus();
    }
  }, [isLoading]);

  // 发送消息
  const sendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || isLoading) return;

      const userMsg: ChatMessage = {
        id: `user_${Date.now()}`,
        type: 'user',
        content: text.trim(),
        timestamp: Date.now(),
      };

      setMessages((prev) => [...prev, userMsg]);
      setInputValue('');
      setIsLoading(true);

      // 模拟延迟后显示loading文本
      const loadingTimer = setTimeout(() => setShowLoadingText(true), 400);

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text.trim(),
            sessionId: session?.sessionId,
            session,
          }),
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data: ChatResponse = await response.json();

        // 记录本次真实 Token 用量
        if (data.tokenUsage) {
          setTokenUsage(data.tokenUsage);
        }

        // 模拟CoT思考过程 (如果返回了结果)
        if (data.type === 'result' || data.type === 'fallback') {
          // 等待loading动画完成
          await new Promise((resolve) =>
            setTimeout(resolve, COT_THINKING_STEPS.reduce((s, step) => s + step.duration, 0))
          );
        }

        clearTimeout(loadingTimer);
        setShowLoadingText(false);

        // 构建Bot消息
        const botMsg: ChatMessage = {
          id: `bot_${Date.now()}`,
          type: 'bot',
          content: data.message,
          timestamp: Date.now(),
          payload: data.payload,
        };

        setMessages((prev) => [...prev, botMsg]);
        setSession(data.session);

        // 如果是问题类型, Bot消息已经包含了快捷选项在payload中
      } catch (error) {
        clearTimeout(loadingTimer);
        setShowLoadingText(false);

        // 区分错误类型，给出更明确的提示
        let errorContent = '😥 抱歉，系统遇到了点问题，请稍后重试。';
        if (error instanceof TypeError && error.message.includes('fetch')) {
          errorContent = '🔌 无法连接到服务器，请确认服务已启动。\n\n> 运行 `npm run dev` 启动开发服务器';
        } else if (error instanceof Error && error.message.includes('HTTP 500')) {
          errorContent = '⚠️ 服务器内部错误，请查看控制台日志排查问题。';
        } else if (error instanceof Error) {
          errorContent = `😥 请求失败：${error.message}`;
        }

        const errorMsg: ChatMessage = {
          id: `error_${Date.now()}`,
          type: 'system',
          content: errorContent,
          timestamp: Date.now(),
        };
        setMessages((prev) => [...prev, errorMsg]);
        console.error('[ChatInterface] Error:', error);
      } finally {
        setIsLoading(false);
      }
    },
    [isLoading, session]
  );

  // 快捷操作点击
  const handleQuickAction = useCallback(
    (label: string) => {
      sendMessage(label);
    },
    [sendMessage]
  );

  // 转人工
  const handleTransferToHuman = useCallback(() => {
    const msg: ChatMessage = {
      id: `sys_${Date.now()}`,
      type: 'system',
      content: '🧑‍💼 正在为你转接人工导购...\n\n预计等待时间：约 2 分钟\n\n你也可以拨打客服热线：**400-888-8888**',
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, msg]);
  }, []);

  // 重新描述需求
  const handleRetry = useCallback(() => {
    setSession(null);
    const welcome = WELCOME_TEMPLATES.default;
    const msg: ChatMessage = {
      id: `sys_${Date.now()}`,
      type: 'system',
      content: '好的，让我们重新开始吧！请描述你的需求 👇',
      timestamp: Date.now(),
      payload: { quickActions: welcome.quickActions },
    };
    setMessages((prev) => [...prev, msg]);
  }, []);

  // 键盘事件
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(inputValue);
    }
  };

  return (
    <div className="chat-container flex flex-col h-screen max-w-2xl mx-auto bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
      {/* ========== 顶部导航栏 ========== */}
      <header className="flex-shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md sticky top-0 z-20">
        <div className="flex items-center gap-3">
          {/* Logo */}
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-sm">
            <span className="text-white text-lg">🛒</span>
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="font-bold text-slate-900 dark:text-white text-base leading-tight">
              智能导购 Agent
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isLoading ? (
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                  思考中...
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500" />
                  在线
                </span>
              )}
            </p>
          </div>
          {/* Token用量指示 */}
          {session && tokenUsage && (
            <div
              className="text-[10px] text-slate-400 dark:text-slate-500 px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800 whitespace-nowrap"
              title={`意图识别 ${tokenUsage.intentRecognition} · CoT推理 ${tokenUsage.cotReasoning} · 理由生成 ${tokenUsage.reasonGeneration}${tokenUsage.templateSaved > 0 ? ` · 模板省 ${tokenUsage.templateSaved}` : ''}`}
            >
              💰 {tokenUsage.total} tokens
            </div>
          )}
        </div>
      </header>

      {/* ========== 消息列表 ========== */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 scroll-smooth">
        {messages.map((msg) => (
          <MessageBubble
            key={msg.id}
            message={msg}
            onQuickAction={handleQuickAction}
            onTransferToHuman={handleTransferToHuman}
            onRetry={handleRetry}
          />
        ))}

        {/* Loading状态 */}
        {isLoading && !showLoadingText && <TypingIndicator />}
        {isLoading && showLoadingText && <LoadingState visible={true} />}

        <div ref={messagesEndRef} />
      </div>

      {/* ========== 输入区域 ========== */}
      <div className="flex-shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md p-3 sm:p-4">
        <div className="flex items-end gap-2">
          {/* 输入框 */}
          <div className="flex-1 relative">
            <textarea
              ref={inputRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={isLoading ? 'AI正在思考中...' : '输入你的需求，例如"送女朋友生日礼物"'}
              disabled={isLoading}
              rows={1}
              className="w-full resize-none rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 pr-12 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent disabled:opacity-50 transition-all"
              style={{ minHeight: '42px', maxHeight: '120px' }}
              onInput={(e) => {
                const target = e.target as HTMLTextAreaElement;
                target.style.height = 'auto';
                target.style.height = Math.min(target.scrollHeight, 120) + 'px';
              }}
            />
            {/* 字数提示 */}
            {inputValue.length > 0 && (
              <span className="absolute right-3 bottom-2 text-[10px] text-slate-400">
                {inputValue.length}
              </span>
            )}
          </div>

          {/* 发送按钮 */}
          <button
            onClick={() => sendMessage(inputValue)}
            disabled={isLoading || !inputValue.trim()}
            className="flex-shrink-0 w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed hover:shadow-lg hover:scale-105 active:scale-95 transition-all"
          >
            {isLoading ? (
              <svg className="w-5 h-5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="32" strokeLinecap="round" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            )}
          </button>
        </div>

        {/* 底部提示 */}
        <p className="text-center text-[10px] text-slate-400 mt-2">
          💡 试试说：&ldquo;送女友生日礼物&rdquo; 或 &ldquo;7000元以内的游戏本&rdquo;
        </p>
      </div>
    </div>
  );
}
