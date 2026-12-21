"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type {
  ChatMessage,
  ConversationSummary,
  CreateConversationResult,
} from "@/types/messages";

/** 我的会话列表（按最近消息倒序）。 */
export function useConversations() {
  return useQuery({
    queryKey: ["conversations"],
    queryFn: () => apiClient.get<{ items: ConversationSummary[] }>("/messages/conversations"),
    select: (data) => data.items,
    refetchInterval: 30_000,
  });
}

/** 未读消息总数（导航角标用）。 */
export function useUnreadCount(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ["messages-unread-count"],
    queryFn: () => apiClient.get<{ count: number }>("/messages/unread-count"),
    select: (data) => data.count,
    refetchInterval: 30_000,
    enabled: options?.enabled ?? true,
  });
}

/** 会话消息（读取即视为已读）。 */
export function useMessages(conversationId: string | undefined) {
  return useQuery({
    queryKey: ["messages", conversationId],
    queryFn: () =>
      apiClient.get<{ items: ChatMessage[]; task_id: string | null }>(
        `/messages/conversations/${conversationId}/messages`
      ),
    enabled: !!conversationId,
    staleTime: 0,
  });
}

/** 发送消息。 */
export function useSendMessage(conversationId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (content: string) =>
      apiClient.post<ChatMessage>(
        `/messages/conversations/${conversationId}/messages`,
        { content }
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      qc.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}

/** 与指定用户创建会话（已存在则复用）。 */
export function useCreateConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (params: { peerUserId: string; taskId?: string }) =>
      apiClient.post<CreateConversationResult>("/messages/conversations", {
        peer_user_id: params.peerUserId,
        task_id: params.taskId ?? null,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["conversations"] });
    },
  });
}
