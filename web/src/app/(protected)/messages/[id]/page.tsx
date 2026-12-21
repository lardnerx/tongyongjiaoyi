"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import { useConversations, useMessages, useSendMessage } from "@/hooks/use-messages";
import { useWsEvent } from "@/hooks/use-ws-events";
import { Button } from "@/components/ui/button";

/** 消息时间展示。 */
function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

export default function ChatPage() {
  const params = useParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, activeRole } = useAuthStore();
  const conversationId = params.id as string;

  const { data, isLoading } = useMessages(conversationId);
  const { data: conversations } = useConversations();
  const sendMessage = useSendMessage(conversationId);
  const [content, setContent] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const messages = data?.items ?? [];
  const conversation = conversations?.find((c) => c.conversation_id === conversationId);
  const peerName = conversation?.peer.name ?? "对话";
  const taskId = conversation?.task_id ?? data?.task_id ?? null;
  const orderHref = taskId
    ? activeRole === "supplier"
      ? `/escort/coach/orders/${taskId}`
      : `/escort/student/orders/${taskId}`
    : null;
  const backHref = activeRole === "supplier" ? "/escort/coach/orders" : "/escort/student/orders";

  // 进入会话即已读，读完刷新未读角标
  useEffect(() => {
    if (data) {
      qc.invalidateQueries({ queryKey: ["messages-unread-count"] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
    }
  }, [data, qc]);

  // 新消息到达时滚动到底部
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  // 对方发来的实时消息
  const handleMessageEvent = useCallback(
    (payload: Record<string, unknown>) => {
      if (payload.conversation_id !== conversationId) return;
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
    },
    [qc, conversationId]
  );
  useWsEvent("message.created", handleMessageEvent);

  const handleSend = () => {
    const text = content.trim();
    if (!text || sendMessage.isPending) return;
    sendMessage.mutate(text, {
      onSuccess: () => {
        setContent("");
        qc.invalidateQueries({ queryKey: ["messages-unread-count"] });
      },
    });
  };

  return (
    <div className="flex h-[100dvh] flex-col bg-gray-50">
      {/* 顶部信息栏 */}
      <div className="flex items-center gap-3 border-b bg-white px-4 py-3">
        <Button variant="ghost" size="sm" onClick={() => router.push("/messages")}>
          返回
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{peerName}</p>
          {orderHref && (
            <button
              type="button"
              className="text-xs text-blue-600 hover:underline"
              onClick={() => router.push(orderHref)}
            >
              查看关联订单
            </button>
          )}
        </div>
        <Button variant="ghost" size="sm" onClick={() => router.push(backHref)}>
          我的订单
        </Button>
      </div>

      {/* 消息列表 */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {isLoading && <p className="text-center text-sm text-gray-400">加载中...</p>}
        {!isLoading && messages.length === 0 && (
          <p className="py-10 text-center text-sm text-gray-400">
            还没有消息，发条消息和对方确认一下上车点吧
          </p>
        )}
        {messages.map((msg) => {
          const mine = msg.sender_id === user?.user_id;
          return (
            <div key={msg.message_id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[78%] rounded-2xl px-3 py-2 text-sm ${
                  mine
                    ? "rounded-br-sm bg-blue-600 text-white"
                    : "rounded-bl-sm border bg-white text-gray-800"
                }`}
              >
                <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                <p className={`mt-1 text-right text-[10px] ${mine ? "text-blue-100" : "text-gray-400"}`}>
                  {formatTime(msg.created_at)}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* 输入区 */}
      <div className="flex items-end gap-2 border-t bg-white px-3 py-3">
        <textarea
          value={content}
          rows={1}
          maxLength={1000}
          placeholder="输入消息..."
          className="max-h-28 min-h-10 flex-1 resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-blue-400"
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
        />
        <Button onClick={handleSend} disabled={!content.trim() || sendMessage.isPending}>
          {sendMessage.isPending ? "发送中" : "发送"}
        </Button>
      </div>
    </div>
  );
}
