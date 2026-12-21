"""站内信仓储：ORM 模型 + 内存/PostgreSQL 两套实现。

会话表 message_conversations 以双方用户为唯一键，消息表 message_messages
挂在会话下。生产环境使用 PostgreSQL 后，服务重启不会丢失历史消息。

仓储返回的会话/消息均为 dict，时间字段为 naive UTC datetime：
- 会话：conversation_id、participants、task_id、created_at、updated_at、read_at
- 消息：message_id、conversation_id、sender_id、content、created_at
"""

from __future__ import annotations

import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Protocol

from sqlalchemy import DateTime, String, Text, UniqueConstraint, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Mapped, mapped_column

from umcp_core.repositories.postgres.models import Base


def utcnow() -> datetime:
    """当前 UTC 时间（naive，与既有表结构保持一致）。"""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class ConversationModel(Base):
    """站内信会话表（一对用户唯一一个会话）。"""

    __tablename__ = "message_conversations"

    conversation_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_a: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    user_b: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    task_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    # 双方各自的最后阅读时间
    read_at_a: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    read_at_b: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint("user_a", "user_b", name="uq_message_conversation_pair"),
    )


class MessageModel(Base):
    """站内信消息表。"""

    __tablename__ = "message_messages"

    message_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    conversation_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    sender_id: Mapped[str] = mapped_column(String(64), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class MessageRepositoryProtocol(Protocol):
    """站内信仓储协议。"""

    def get_or_create_conversation(
        self, user_a: str, user_b: str, task_id: str | None = None
    ) -> dict[str, Any]: ...

    def get_conversation(self, conversation_id: str) -> dict[str, Any] | None: ...

    def list_conversations(self, user_id: str) -> list[dict[str, Any]]: ...

    def list_messages(
        self, conversation_id: str, limit: int = 100
    ) -> list[dict[str, Any]]: ...

    def append_message(
        self, conversation_id: str, sender_id: str, content: str
    ) -> dict[str, Any]: ...

    def mark_read(
        self, conversation_id: str, user_id: str, at: datetime | None = None
    ) -> None: ...


MessageRepository = MessageRepositoryProtocol


def _unread(messages: list[dict[str, Any]], user_id: str, read_at: datetime | None) -> int:
    """统计未读：对方发送且晚于本人最后阅读时间。"""
    return sum(
        1
        for msg in messages
        if msg["sender_id"] != user_id
        and (read_at is None or msg["created_at"] > read_at)
    )


class InMemoryMessageRepository:
    """内存站内信仓储（开发与测试用）。"""

    def __init__(self) -> None:
        self._conversations: dict[str, dict[str, Any]] = {}
        self._messages: dict[str, list[dict[str, Any]]] = {}
        self._lock = threading.RLock()

    def get_or_create_conversation(
        self, user_a: str, user_b: str, task_id: str | None = None
    ) -> dict[str, Any]:
        with self._lock:
            pair = {user_a, user_b}
            for conv in self._conversations.values():
                if set(conv["participants"]) == pair:
                    if task_id and not conv["task_id"]:
                        conv["task_id"] = task_id
                        conv["updated_at"] = utcnow()
                    return dict(conv)

            now = utcnow()
            conversation_id = f"conv_{uuid.uuid4().hex[:12]}"
            conv = {
                "conversation_id": conversation_id,
                "participants": [user_a, user_b],
                "task_id": task_id,
                "created_at": now,
                "updated_at": now,
                "read_at": {user_a: now, user_b: now},
            }
            self._conversations[conversation_id] = conv
            self._messages[conversation_id] = []
            return dict(conv)

    def get_conversation(self, conversation_id: str) -> dict[str, Any] | None:
        with self._lock:
            conv = self._conversations.get(conversation_id)
            return dict(conv) if conv is not None else None

    def list_conversations(self, user_id: str) -> list[dict[str, Any]]:
        with self._lock:
            items: list[dict[str, Any]] = []
            for conv in self._conversations.values():
                if user_id not in conv["participants"]:
                    continue
                messages = self._messages.get(conv["conversation_id"], [])
                item = dict(conv)
                item["last_message"] = dict(messages[-1]) if messages else None
                item["unread_count"] = _unread(
                    messages, user_id, conv["read_at"].get(user_id)
                )
                items.append(item)
            items.sort(key=lambda item: item["updated_at"], reverse=True)
            return items

    def list_messages(
        self, conversation_id: str, limit: int = 100
    ) -> list[dict[str, Any]]:
        with self._lock:
            messages = self._messages.get(conversation_id, [])
            return [dict(msg) for msg in messages[-limit:]]

    def append_message(
        self, conversation_id: str, sender_id: str, content: str
    ) -> dict[str, Any]:
        with self._lock:
            conv = self._conversations.get(conversation_id)
            if conv is None:
                raise KeyError(f"会话不存在: {conversation_id}")
            message = {
                "message_id": f"msg_{uuid.uuid4().hex[:12]}",
                "conversation_id": conversation_id,
                "sender_id": sender_id,
                "content": content,
                "created_at": utcnow(),
            }
            self._messages.setdefault(conversation_id, []).append(message)
            conv["updated_at"] = message["created_at"]
            conv["read_at"][sender_id] = message["created_at"]
            return dict(message)

    def mark_read(
        self, conversation_id: str, user_id: str, at: datetime | None = None
    ) -> None:
        with self._lock:
            conv = self._conversations.get(conversation_id)
            if conv is None:
                return
            conv["read_at"][user_id] = at or utcnow()


class PostgresMessageRepository:
    """PostgreSQL 站内信仓储（生产用）。"""

    def __init__(self, session_factory: Any) -> None:
        self._session_factory = session_factory

    def get_or_create_conversation(
        self, user_a: str, user_b: str, task_id: str | None = None
    ) -> dict[str, Any]:
        with self._session_factory() as session:
            conv = (
                session.query(ConversationModel)
                .filter(
                    or_(
                        (ConversationModel.user_a == user_a)
                        & (ConversationModel.user_b == user_b),
                        (ConversationModel.user_a == user_b)
                        & (ConversationModel.user_b == user_a),
                    )
                )
                .first()
            )
            if conv is not None:
                if task_id and not conv.task_id:
                    conv.task_id = task_id
                    conv.updated_at = utcnow()
                    session.commit()
                return self._conversation_dict(conv)

            now = utcnow()
            conv = ConversationModel(
                conversation_id=f"conv_{uuid.uuid4().hex[:12]}",
                user_a=user_a,
                user_b=user_b,
                task_id=task_id,
                created_at=now,
                updated_at=now,
                read_at_a=now,
                read_at_b=now,
            )
            session.add(conv)
            try:
                session.commit()
            except IntegrityError:
                # 并发创建同一会话：回滚后复用已存在的会话
                session.rollback()
                return self.get_or_create_conversation(user_a, user_b, task_id)
            return self._conversation_dict(conv)

    def get_conversation(self, conversation_id: str) -> dict[str, Any] | None:
        with self._session_factory() as session:
            conv = session.get(ConversationModel, conversation_id)
            return self._conversation_dict(conv) if conv is not None else None

    def list_conversations(self, user_id: str) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            rows = (
                session.query(ConversationModel)
                .filter(
                    or_(
                        ConversationModel.user_a == user_id,
                        ConversationModel.user_b == user_id,
                    )
                )
                .order_by(ConversationModel.updated_at.desc())
                .all()
            )
            items: list[dict[str, Any]] = []
            for conv in rows:
                item = self._conversation_dict(conv)
                last = (
                    session.query(MessageModel)
                    .filter(MessageModel.conversation_id == conv.conversation_id)
                    .order_by(MessageModel.created_at.desc())
                    .first()
                )
                item["last_message"] = self._message_dict(last) if last else None
                item["unread_count"] = self._unread_in_session(session, conv, user_id)
                items.append(item)
            return items

    def list_messages(
        self, conversation_id: str, limit: int = 100
    ) -> list[dict[str, Any]]:
        with self._session_factory() as session:
            rows = (
                session.query(MessageModel)
                .filter(MessageModel.conversation_id == conversation_id)
                .order_by(MessageModel.created_at.desc())
                .limit(limit)
                .all()
            )
            return [self._message_dict(m) for m in reversed(rows)]

    def append_message(
        self, conversation_id: str, sender_id: str, content: str
    ) -> dict[str, Any]:
        with self._session_factory() as session:
            conv = session.get(ConversationModel, conversation_id)
            if conv is None:
                raise KeyError(f"会话不存在: {conversation_id}")
            message = MessageModel(
                message_id=f"msg_{uuid.uuid4().hex[:12]}",
                conversation_id=conversation_id,
                sender_id=sender_id,
                content=content,
                created_at=utcnow(),
            )
            session.add(message)
            conv.updated_at = message.created_at
            if sender_id == conv.user_a:
                conv.read_at_a = message.created_at
            elif sender_id == conv.user_b:
                conv.read_at_b = message.created_at
            session.commit()
            return self._message_dict(message)

    def mark_read(
        self, conversation_id: str, user_id: str, at: datetime | None = None
    ) -> None:
        with self._session_factory() as session:
            conv = session.get(ConversationModel, conversation_id)
            if conv is None:
                return
            now = at or utcnow()
            if user_id == conv.user_a:
                conv.read_at_a = now
            elif user_id == conv.user_b:
                conv.read_at_b = now
            else:
                return
            session.commit()

    @staticmethod
    def _conversation_dict(conv: ConversationModel) -> dict[str, Any]:
        return {
            "conversation_id": conv.conversation_id,
            "participants": [conv.user_a, conv.user_b],
            "task_id": conv.task_id,
            "created_at": conv.created_at,
            "updated_at": conv.updated_at,
            "read_at": {conv.user_a: conv.read_at_a, conv.user_b: conv.read_at_b},
        }

    @staticmethod
    def _message_dict(message: MessageModel) -> dict[str, Any]:
        return {
            "message_id": message.message_id,
            "conversation_id": message.conversation_id,
            "sender_id": message.sender_id,
            "content": message.content,
            "created_at": message.created_at,
        }

    @staticmethod
    def _unread_in_session(session: Any, conv: ConversationModel, user_id: str) -> int:
        read_at = conv.read_at_a if user_id == conv.user_a else conv.read_at_b
        query = session.query(func.count(MessageModel.message_id)).filter(
            MessageModel.conversation_id == conv.conversation_id,
            MessageModel.sender_id != user_id,
        )
        if read_at is not None:
            query = query.filter(MessageModel.created_at > read_at)
        return int(query.scalar() or 0)
