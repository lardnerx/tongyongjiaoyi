"""站内信 router：客户与司机之间的私信会话与消息。"""

from __future__ import annotations

import threading
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from umcp_core.core.base import User
from umcp_core.events.bus import Event
from umcp_core.events.types import EventType
from umcp_core.server import UMCPServer
from umcp_core.transport.deps import get_current_user, get_server
from umcp_core.transport.errors import (
    IllegalStateError,
    NotFoundError,
    PermissionDeniedError,
    ValidationError,
)
from umcp_core.transport.schemas import Envelope, ok

router = APIRouter(prefix="/api/v1/messages", tags=["messages"])

# 单条消息最大长度
MAX_CONTENT_LENGTH = 1000

# 内存存储（MVP 阶段，与好友模块一致；服务重启后清空）
_conversations: dict[str, dict] = {}  # conversation_id -> conversation
_messages: dict[str, list[dict]] = {}  # conversation_id -> [message]
_store_lock = threading.RLock()


def reset_message_store() -> None:
    """清空内存存储（测试用）。"""
    with _store_lock:
        _conversations.clear()
        _messages.clear()


class CreateConversationModel(BaseModel):
    peer_user_id: str
    # 关联订单（可选），便于在会话中识别是哪一单
    task_id: str | None = None


class SendMessageModel(BaseModel):
    content: str


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _user_brief(server: UMCPServer, user_id: str) -> dict:
    """用户简要资料（昵称/头像），查不到时回退展示 ID。"""
    repo = getattr(server, "user_repo", None)
    user = repo.find_by_id(user_id) if repo is not None else None
    metadata = (getattr(user, "metadata", None) or {}) if user is not None else {}
    name = getattr(user, "name", None) if user is not None else None
    return {
        "user_id": user_id,
        "name": name or user_id,
        "avatar_url": metadata.get("avatar_url"),
    }


def _find_conversation(user_a: str, user_b: str) -> dict | None:
    """按双方用户查找已存在的会话。"""
    pair = {user_a, user_b}
    for conv in _conversations.values():
        if set(conv["participants"]) == pair:
            return conv
    return None


def _get_conversation_or_403(conversation_id: str, user_id: str) -> dict:
    conv = _conversations.get(conversation_id)
    if conv is None:
        raise NotFoundError(message="会话不存在")
    if user_id not in conv["participants"]:
        raise PermissionDeniedError(message="只能查看自己的会话")
    return conv


def _unread_count(conversation: dict, user_id: str) -> int:
    """统计某人未读消息数（对方发送且晚于自己最后阅读时间）。"""
    read_at = conversation["read_at"].get(user_id)
    count = 0
    for msg in _messages.get(conversation["conversation_id"], []):
        if msg["sender_id"] == user_id:
            continue
        if read_at is None or msg["created_at"] > read_at:
            count += 1
    return count


@router.post("/conversations", response_model=Envelope)
async def create_conversation(
    req: CreateConversationModel,
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
) -> Envelope:
    """与指定用户创建会话（已存在则复用）。"""
    me = current_user.user_id
    peer = req.peer_user_id.strip()
    if not peer:
        raise ValidationError(message="请选择沟通对象")
    if peer == me:
        raise IllegalStateError(message="不能和自己创建会话")
    repo = getattr(server, "user_repo", None)
    if repo is not None and repo.find_by_id(peer) is None:
        raise NotFoundError(message="对方用户不存在")

    with _store_lock:
        conv = _find_conversation(me, peer)
        if conv is None:
            conversation_id = f"conv_{uuid.uuid4().hex[:12]}"
            now = _now()
            conv = {
                "conversation_id": conversation_id,
                "participants": [me, peer],
                "task_id": req.task_id or None,
                "created_at": now,
                "updated_at": now,
                "read_at": {me: now, peer: now},
            }
            _conversations[conversation_id] = conv
            _messages[conversation_id] = []
        elif req.task_id and not conv.get("task_id"):
            # 后续通过某个订单进入时补上关联订单
            conv["task_id"] = req.task_id
            conv["updated_at"] = _now()

    return ok(
        {
            "conversation_id": conv["conversation_id"],
            "task_id": conv.get("task_id"),
        }
    )


@router.get("/conversations", response_model=Envelope)
async def list_conversations(
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
) -> Envelope:
    """我的会话列表（按最近消息倒序）。"""
    me = current_user.user_id
    with _store_lock:
        items = []
        for conv in _conversations.values():
            if me not in conv["participants"]:
                continue
            peer_id = next(p for p in conv["participants"] if p != me)
            messages = _messages.get(conv["conversation_id"], [])
            items.append(
                {
                    "conversation_id": conv["conversation_id"],
                    "task_id": conv.get("task_id"),
                    "peer": _user_brief(server, peer_id),
                    "last_message": messages[-1] if messages else None,
                    "unread_count": _unread_count(conv, me),
                    "updated_at": conv["updated_at"],
                }
            )
        items.sort(key=lambda item: item["updated_at"], reverse=True)
    return ok({"items": items})


@router.get("/unread-count", response_model=Envelope)
async def get_unread_count(
    current_user: User = Depends(get_current_user),
) -> Envelope:
    """全部会话未读消息总数（导航角标用）。"""
    me = current_user.user_id
    with _store_lock:
        total = sum(
            _unread_count(conv, me)
            for conv in _conversations.values()
            if me in conv["participants"]
        )
    return ok({"count": total})


@router.get("/conversations/{conversation_id}/messages", response_model=Envelope)
async def list_messages(
    conversation_id: str,
    limit: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(get_current_user),
) -> Envelope:
    """会话消息（按时间正序返回最近 limit 条），读取后自动标记已读。"""
    me = current_user.user_id
    with _store_lock:
        conv = _get_conversation_or_403(conversation_id, me)
        messages = _messages.get(conversation_id, [])[-limit:]
        # 进入会话即视为已读
        conv["read_at"][me] = _now()
    return ok({"items": messages, "task_id": conv.get("task_id")})


@router.post("/conversations/{conversation_id}/messages", response_model=Envelope)
async def send_message(
    conversation_id: str,
    req: SendMessageModel,
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
) -> Envelope:
    """发送消息，并实时推送给对方。"""
    me = current_user.user_id
    content = req.content.strip()
    if not content:
        raise ValidationError(message="消息内容不能为空")
    if len(content) > MAX_CONTENT_LENGTH:
        raise ValidationError(message=f"消息不能超过 {MAX_CONTENT_LENGTH} 字")

    with _store_lock:
        conv = _get_conversation_or_403(conversation_id, me)
        message = {
            "message_id": f"msg_{uuid.uuid4().hex[:12]}",
            "conversation_id": conversation_id,
            "sender_id": me,
            "content": content,
            "created_at": _now(),
        }
        _messages.setdefault(conversation_id, []).append(message)
        conv["updated_at"] = message["created_at"]
        conv["read_at"][me] = message["created_at"]

    # payload.user_id 指向接收方，用于 WebSocket 推送到对方
    peer_id = next(p for p in conv["participants"] if p != me)
    server.event_bus.publish(
        Event(
            type=EventType.MESSAGE_CREATED,
            source_layer="ESCORT",
            payload={
                "message_id": message["message_id"],
                "conversation_id": conversation_id,
                "sender_id": me,
                "user_id": peer_id,
                "preview": content[:50],
            },
        )
    )
    return ok(message)
