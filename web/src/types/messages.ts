/** 站内信用户简要资料（昵称/头像）。 */
export interface UserBrief {
  user_id: string;
  name: string;
  avatar_url: string | null;
}

/** 单条聊天消息。 */
export interface ChatMessage {
  message_id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

/** 会话摘要（会话列表用）。 */
export interface ConversationSummary {
  conversation_id: string;
  /** 关联订单 ID（从订单进入时写入）。 */
  task_id: string | null;
  peer: UserBrief;
  last_message: ChatMessage | null;
  unread_count: number;
  updated_at: string;
}

/** 创建会话返回。 */
export interface CreateConversationResult {
  conversation_id: string;
  task_id: string | null;
}
