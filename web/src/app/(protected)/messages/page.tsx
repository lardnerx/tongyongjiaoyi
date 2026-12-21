"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useConversations } from "@/hooks/use-messages";
import { useWsEvent } from "@/hooks/use-ws-events";
import { useAuthStore } from "@/lib/auth-store";
import { Button } from "@/components/ui/button";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1";

/** 头像为后端相对路径，需要拼上接口域名。 */
function fullAvatarUrl(path: string | null): string | null {
  if (!path) return null;
  return `${API_BASE_URL.replace("/api/v1", "")}${path}`;
}

/** 会话时间展示：今天显示时分，其它显示月日。 */
function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  return sameDay
    ? date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString("zh-CN", { month: "2-digit", day: "2-digit" });
}

export default function MessagesPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { activeRole } = useAuthStore();
  const backHref = activeRole === "supplier" ? "/dashboard" : "/services";

  const { data: conversations, isLoading } = useConversations();

  // 收到新消息时刷新会话列表与未读数
  const handleMessageEvent = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["conversations"] });
    qc.invalidateQueries({ queryKey: ["messages-unread-count"] });
  }, [qc]);
  useWsEvent("message.created", handleMessageEvent);

  return (
    <div className="app-shell">
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">消息中心</h1>
          <Button variant="ghost" onClick={() => router.push(backHref)}>
            返回
          </Button>
        </div>

        {isLoading && <p className="py-8 text-center text-sm text-gray-500">加载中...</p>}
        {!isLoading && conversations && conversations.length === 0 && (
          <p className="py-8 text-center text-sm text-gray-500">
            暂无消息。抢单成功后，可在订单详情与对方发起沟通。
          </p>
        )}

        <div className="space-y-2">
          {conversations?.map((conv) => {
            const avatar = fullAvatarUrl(conv.peer.avatar_url);
            return (
            <div
              key={conv.conversation_id}
              role="button"
              tabIndex={0}
              className="flex cursor-pointer items-center gap-3 rounded-lg border bg-white p-4 transition hover:shadow-md"
              onClick={() => router.push(`/messages/${conv.conversation_id}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  router.push(`/messages/${conv.conversation_id}`);
                }
              }}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-50 text-sm font-medium text-blue-600">
                {avatar ? (
                  <img
                    src={avatar}
                    alt={conv.peer.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  conv.peer.name.slice(0, 1)
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-medium">{conv.peer.name}</p>
                  <span className="shrink-0 text-xs text-gray-400">
                    {formatTime(conv.updated_at)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-sm text-gray-500">
                  {conv.last_message ? conv.last_message.content : "暂无消息"}
                </p>
              </div>
              {conv.unread_count > 0 && (
                <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1.5 text-xs text-white">
                  {conv.unread_count > 99 ? "99+" : conv.unread_count}
                </span>
              )}
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
