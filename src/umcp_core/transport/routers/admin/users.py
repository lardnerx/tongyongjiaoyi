"""管理员用户管理 router（列表、搜索、禁用/启用、重置密码）。"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from umcp_core.core.base import User
from umcp_core.layers.l1.access import hash_password
from umcp_core.server import UMCPServer
from umcp_core.transport.deps import get_server, require_admin
from umcp_core.transport.errors import IllegalStateError, NotFoundError
from umcp_core.transport.schemas import Envelope, ok

router = APIRouter(prefix="/api/v1/admin", tags=["admin-users"])


class UserStatusRequest(BaseModel):
    """启用/禁用用户请求。"""

    disabled: bool


class ResetPasswordRequest(BaseModel):
    """管理员重置用户密码请求。"""

    new_password: str = Field(min_length=6, max_length=64)


def _created_at_of(user: User) -> str | None:
    """注册时间：注册时写入 metadata；历史用户缺失时返回 None。"""
    value = (user.metadata or {}).get("created_at")
    return str(value) if value else None


def _to_user_info(user: User) -> dict[str, Any]:
    """用户列表响应项（不含密码等敏感元数据）。"""
    metadata = user.metadata or {}
    return {
        "user_id": user.user_id,
        "name": user.name,
        "phone": metadata.get("phone") or None,
        "roles": sorted(user.roles.keys()),
        "active_role": (
            user.active_role.role_type if user.active_role is not None else None
        ),
        "disabled": bool(metadata.get("disabled")),
        "avatar_url": metadata.get("avatar_url") or None,
        "created_at": _created_at_of(user),
    }


def _invalidate_auth_cache(server: UMCPServer, user: User) -> None:
    """禁用/重置密码后清除认证缓存，避免旧资料继续通过登录。"""
    provider = getattr(server, "auth_provider", None)
    phone = (user.metadata or {}).get("phone")
    invalidate = getattr(provider, "invalidate", None)
    if phone and callable(invalidate):
        invalidate(str(phone))


@router.get("/users", response_model=Envelope)
async def list_users(
    keyword: str | None = Query(default=None),
    role: str | None = Query(default=None),
    status: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """用户列表：支持按昵称/手机号/用户 ID 搜索，按角色与状态过滤。"""
    if server.user_repo is None:
        raise IllegalStateError(message="用户仓储未注册")
    users = server.user_repo.list_all()

    keyword = (keyword or "").strip().lower()
    role = (role or "").strip().lower()
    status = (status or "").strip().lower()

    filtered: list[User] = []
    for user in users:
        metadata = user.metadata or {}
        if role and role not in user.roles:
            continue
        disabled = bool(metadata.get("disabled"))
        if status == "disabled" and not disabled:
            continue
        if status == "active" and disabled:
            continue
        if keyword:
            haystack = " ".join(
                [
                    user.user_id,
                    user.name or "",
                    str(metadata.get("phone") or ""),
                ]
            ).lower()
            if keyword not in haystack:
                continue
        filtered.append(user)

    # 新注册用户在前；缺少注册时间的历史用户排在后面
    filtered.sort(
        key=lambda item: str((item.metadata or {}).get("created_at") or ""),
        reverse=True,
    )
    total = len(filtered)
    start = (page - 1) * page_size
    page_items = filtered[start : start + page_size]
    return ok(
        {
            "items": [_to_user_info(user) for user in page_items],
            "total": total,
            "page": page,
            "page_size": page_size,
        }
    )


@router.put("/users/{user_id}/status", response_model=Envelope)
async def update_user_status(
    user_id: str,
    req: UserStatusRequest,
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """启用/禁用用户；禁用后该账号无法登录。"""
    if server.user_repo is None:
        raise IllegalStateError(message="用户仓储未注册")
    if req.disabled and user_id == admin.user_id:
        raise IllegalStateError(message="不能禁用当前登录的管理员账号")
    user = server.user_repo.find_by_id(user_id)
    if user is None:
        raise NotFoundError(message=f"用户 {user_id} 不存在")
    metadata = user.metadata or {}
    metadata["disabled"] = bool(req.disabled)
    if req.disabled:
        metadata["disabled_at"] = datetime.now(timezone.utc).isoformat()
    else:
        metadata.pop("disabled_at", None)
    user.metadata = metadata
    server.user_repo.save(user)
    _invalidate_auth_cache(server, user)
    return ok(_to_user_info(user))


@router.post("/users/{user_id}/reset-password", response_model=Envelope)
async def reset_user_password(
    user_id: str,
    req: ResetPasswordRequest,
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """管理员重置用户密码（无需旧密码），重置后立即生效。"""
    if server.user_repo is None:
        raise IllegalStateError(message="用户仓储未注册")
    user = server.user_repo.find_by_id(user_id)
    if user is None:
        raise NotFoundError(message=f"用户 {user_id} 不存在")
    try:
        server.user_repo.update_password(user_id, hash_password(req.new_password))
    except KeyError as e:
        raise NotFoundError(message=f"用户 {user_id} 不存在") from e
    _invalidate_auth_cache(server, user)
    return ok({"user_id": user_id, "message": "密码已重置"})
