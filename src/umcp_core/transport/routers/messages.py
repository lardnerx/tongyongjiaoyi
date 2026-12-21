"""站内信 router：客户与司机之间的私信会话与消息。

会话与消息通过 UMCPServer.message_repo 存储（生产为 PostgreSQL），
服务重启后历史消息不会丢失。
"""

from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from umcp_core.core.base import User
from umcp_core.events.bus import Event
from umcp_core.events.types import EventType
from umcp_core.server import UMCPServer
from umcp_core.shared.messaging.repository import (
    InMemoryMessageRepository,
    MessageRepositoryProtocol,
)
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


class CreateConversationModel(BaseModel):
    peer_user_id: str
    # 关联订单（可选），便于在会话中识别是哪一单
    task_id: str | None = None


class SendMessageModel(BaseModel):
    content: str


def _get_repo(server: UMCPServer) -> MessageRepositoryProtocol:
    """取站内信仓储；极端情况（未装配仓储）退化为进程内存实现。"""
    repo = server.message_repo
    if repo is None:
        repo = InMemoryMessageRepository()
        server.message_repo = repo
    return repo


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value is not None else None


def _serialize_message(message: dict) -> dict:
    """仓储消息转 API 消息（时间转 ISO 字符串）。"""
    data = dict(message)
    data["created_at"] = _iso(message.get("created_at"))
    return data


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


def _get_conversation_or_403(
    repo: MessageRepositoryProtocol, conversation_id: str, user_id: str
) -> dict:
    conv = repo.get_conversation(conversation_id)
    if conv is None:
        raise NotFoundError(message="会话不存在")
    if user_id not in conv["participants"]:
        raise PermissionDeniedError(message="只能查看自己的会话")
    return conv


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

    conv = _get_repo(server).get_or_create_conversation(me, peer, req.task_id or None)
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
    items = []
    for conv in _get_repo(server).list_conversations(me):
        peer_id = next(p for p in conv["participants"] if p != me)
        last_message = conv.get("last_message")
        items.append(
            {
                "conversation_id": conv["conversation_id"],
                "task_id": conv.get("task_id"),
                "peer": _user_brief(server, peer_id),
                "last_message": (
                    _serialize_message(last_message) if last_message else None
                ),
                "unread_count": conv.get("unread_count", 0),
                "updated_at": _iso(conv["updated_at"]),
            }
        )
    return ok({"items": items})


@router.get("/unread-count", response_model=Envelope)
async def get_unread_count(
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
) -> Envelope:
    """全部会话未读消息总数（导航角标用）。"""
    me = current_user.user_id
    total = sum(
        conv.get("unread_count", 0)
        for conv in _get_repo(server).list_conversations(me)
    )
    return ok({"count": total})


@router.get("/conversations/{conversation_id}/messages", response_model=Envelope)
async def list_messages(
    conversation_id: str,
    limit: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
) -> Envelope:
    """会话消息（按时间正序返回最近 limit 条），读取后自动标记已读。"""
    me = current_user.user_id
    repo = _get_repo(server)
    conv = _get_conversation_or_403(repo, conversation_id, me)
    messages = repo.list_messages(conversation_id, limit)
    # 进入会话即视为已读
    repo.mark_read(conversation_id, me)
    return ok(
        {
            "items": [_serialize_message(m) for m in messages],
            "task_id": conv.get("task_id"),
        }
    )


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

    repo = _get_repo(server)
    conv = _get_conversation_or_403(repo, conversation_id, me)
    message = repo.append_message(conversation_id, me, content)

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
    return ok(_serialize_message(message))
