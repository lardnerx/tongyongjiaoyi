"""初始管理员账号引导。

生产环境通过环境变量配置首个管理员（手机号即登录用户名）：
``UMCP_ADMIN_PHONE`` / ``UMCP_ADMIN_PASSWORD`` / ``UMCP_ADMIN_NAME``。

启动时若账号不存在则创建；已存在时只补齐 admin 角色，不覆盖已有密码，
避免重启把后台修改过的密码重置回环境变量值。
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from umcp_core.core.base import PermissionSet, Role, User
from umcp_core.core.domain import Credential
from umcp_core.layers.l1.access import hash_password
from umcp_core.server import UMCPServer

logger = logging.getLogger(__name__)


class AdminRole(Role):
    """管理员角色（后台规则/用户/订单/服务管理）。"""

    def __init__(self) -> None:
        self._perms = PermissionSet(
            {"manage_rules", "manage_users", "manage_orders", "manage_services"}
        )

    @property
    def role_type(self) -> str:
        return "admin"

    @property
    def permissions(self) -> PermissionSet:
        return self._perms


class _SeedAdminUser(User):
    """引导创建的管理员账号（密码以 metadata.password_hash 为准）。"""

    def authenticate(self, credential: Credential) -> bool:
        return (
            credential.type == "phone"
            and credential.token == self.metadata.get("phone")
        )


def _invalidate_auth_cache(server: UMCPServer, phone: str) -> None:
    provider = getattr(server, "auth_provider", None)
    invalidate = getattr(provider, "invalidate", None)
    if callable(invalidate):
        invalidate(phone)


def ensure_admin_account(
    server: UMCPServer,
    phone: str,
    password: str,
    name: str = "管理员",
) -> bool:
    """确保指定手机号的管理员账号存在。

    Returns:
        True 表示本次创建了账号或补齐了管理员角色；False 表示无需变更。
    """
    phone = (phone or "").strip()
    if not phone or not password:
        return False
    repo = getattr(server, "user_repo", None)
    if repo is None:
        return False

    existing = repo.find_by_phone(phone)
    if existing is not None:
        if "admin" in (existing.roles or {}):
            return False
        existing.add_role(AdminRole())
        repo.save(existing)
        _invalidate_auth_cache(server, phone)
        logger.info("[ADMIN] 已为既有账号补齐管理员角色 phone=%s", phone)
        return True

    metadata: dict[str, Any] = {
        "phone": phone,
        "password_hash": hash_password(password),
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    user = _SeedAdminUser(name=name or "管理员", metadata=metadata)
    user.add_role(AdminRole())
    repo.save(user)
    _invalidate_auth_cache(server, phone)
    logger.info("[ADMIN] 已创建管理员账号 phone=%s name=%s", phone, user.name)
    return True


def ensure_admin_from_config(server: UMCPServer, config: Any) -> None:
    """按 TransportConfig 中的管理员配置执行引导；异常不阻断服务启动。"""
    phone = getattr(config, "admin_phone", "") or ""
    password = getattr(config, "admin_password", "") or ""
    name = getattr(config, "admin_name", "管理员") or "管理员"
    if not phone or not password:
        return
    try:
        ensure_admin_account(server, phone, password, name)
    except Exception as e:
        logger.warning("[ADMIN] 初始管理员账号创建失败: %s", e)
