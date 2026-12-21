"""站内信存储（会话与消息持久化）。"""

from umcp_core.shared.messaging.repository import (
    ConversationModel,
    InMemoryMessageRepository,
    MessageModel,
    MessageRepositoryProtocol,
    PostgresMessageRepository,
)

__all__ = [
    "ConversationModel",
    "InMemoryMessageRepository",
    "MessageModel",
    "MessageRepositoryProtocol",
    "PostgresMessageRepository",
]
