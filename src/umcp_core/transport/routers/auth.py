"""认证路由：登录、刷新、登出、当前用户、头像上传。"""

from __future__ import annotations

import logging
import re
import uuid
from pathlib import Path
from typing import Any

import jwt as pyjwt
from fastapi import APIRouter, Depends, Request, UploadFile, File
from pydantic import BaseModel, Field

from umcp_core.core.base import User
from umcp_core.core.domain import Credential
from umcp_core.server import UMCPServer
from umcp_core.transport.deps import get_current_user, get_jwt_service, get_server
from umcp_core.transport.auth import JwtService, user_from_claims
from umcp_core.transport.errors import (
    IllegalStateError,
    InvalidCredentialError,
    NotFoundError,
    PermissionDeniedError,
    ValidationError,
)
from umcp_core.transport.schemas import Envelope, ok

logger = logging.getLogger(__name__)

# 头像存储目录
AVATAR_DIR = Path(__file__).resolve().parent.parent.parent.parent.parent / "uploads" / "avatars"
# 司机收款码存储目录
PAYMENT_QR_DIR = Path(__file__).resolve().parent.parent.parent.parent.parent / "uploads" / "payment_qr"

router = APIRouter()

# 中国大陆手机号：1 开头，第二位 3-9，共 11 位数字
CN_MOBILE_PATTERN = re.compile(r"^1[3-9]\d{9}$")

# 注册可选身份：需求方（发出订单）/ 供给方（接单）
REGISTER_ROLE_ALIASES = {
    "demander": "demander",
    "member": "demander",
    "customer": "demander",
    "supplier": "supplier",
}


def _ensure_avatar_dir() -> Path:
    """确保头像存储目录存在并返回。"""
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    return AVATAR_DIR


class LoginRequest(BaseModel):
    credential_type: str
    token: str
    password: str = ""


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "Bearer"
    expires_in: int


class RegisterRequest(BaseModel):
    phone: str
    name: str
    password: str = ""
    # 注册身份：demander（客户/会员）或 supplier（司机）；为空时兼容旧逻辑授予双角色
    role: str = ""


class RefreshRequest(BaseModel):
    refresh_token: str


class UserInfo(BaseModel):
    user_id: str
    name: str
    roles: list[str]
    active_role: str | None
    avatar_url: str | None = None
    # 司机收款码图片（微信/支付宝静态收款码），完成订单后向客户出示
    payment_qr_url: str | None = None


class UpdateProfileRequest(BaseModel):
    """修改个人资料请求（当前仅支持昵称）。"""

    name: str = Field(default="", max_length=40)


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str


class ResetPasswordRequest(BaseModel):
    phone: str
    new_password: str


@router.post("/login", response_model=Envelope[TokenResponse])
async def login(
    req: LoginRequest,
    server: UMCPServer = Depends(get_server),
    jwt_service: JwtService = Depends(get_jwt_service),
) -> Envelope[TokenResponse]:
    """凭据登录，返回 token 对。支持可选密码验证。"""
    credential = Credential(type=req.credential_type, token=req.token)
    if req.password:
        credential.payload["password"] = req.password
    try:
        user = server.auth_provider.authenticate(credential)
        logger.info("用户登录成功 user_id=%s", user.user_id)
    except ValueError as e:
        raise InvalidCredentialError(message=str(e)) from e
    tokens = jwt_service.issue(user)
    return ok(tokens)


@router.post("/register", response_model=Envelope[TokenResponse])
async def register(
    req: RegisterRequest,
    server: UMCPServer = Depends(get_server),
    jwt_service: JwtService = Depends(get_jwt_service),
) -> Envelope[TokenResponse]:
    """手机号注册，返回 token 对（自动登录）。支持可选密码。"""
    phone = req.phone.strip()
    if not CN_MOBILE_PATTERN.fullmatch(phone):
        raise InvalidCredentialError(message="请输入正确的 11 位大陆手机号")
    role = REGISTER_ROLE_ALIASES.get(req.role.strip().lower(), "")
    if req.role.strip() and not role:
        raise InvalidCredentialError(message="注册身份不正确，请选择客户或司机")
    credential = Credential(type="phone", token=phone)
    credential.payload["role"] = role
    if req.password:
        credential.payload["password"] = req.password
    try:
        user = server.auth_provider.register(credential, name=req.name)
        logger.info("用户注册成功 user_id=%s name=%s", user.user_id, user.name)
    except ValueError as e:
        raise InvalidCredentialError(message=str(e)) from e
    tokens = jwt_service.issue(user)
    return ok(tokens)


@router.post("/refresh", response_model=Envelope[TokenResponse])
async def refresh(
    req: RefreshRequest,
    jwt_service: JwtService = Depends(get_jwt_service),
) -> Envelope[TokenResponse]:
    """用 refresh_token 换新 access_token，并吊销旧 refresh_token（轮换）。"""
    try:
        payload = jwt_service.decode(req.refresh_token)
    except pyjwt.InvalidTokenError as e:
        raise InvalidCredentialError(message=f"refresh token 无效: {e}") from e
    if payload.get("type") != "refresh":
        raise InvalidCredentialError(message="非 refresh token")
    if jwt_service.is_revoked(payload.get("jti", "")):
        raise InvalidCredentialError(message="refresh token 已吊销")

    # 吊销旧 refresh token（token 轮换，防止重放）
    old_jti = payload.get("jti")
    if old_jti:
        jwt_service.revoke(old_jti)

    # 重建 User 并签发新 token 对
    user = user_from_claims(payload)
    tokens = jwt_service.issue(user)
    return ok(tokens)


@router.post("/logout", response_model=Envelope)
async def logout(
    request: Request,
    current_user: User = Depends(get_current_user),
    jwt_service: JwtService = Depends(get_jwt_service),
    server: UMCPServer = Depends(get_server),
) -> Envelope:
    """登出，吊销当前 access token 及其关联的 refresh token。"""
    # 从 Authorization header 提取 token 并解码获取 jti
    auth_header = request.headers.get("Authorization", "")
    token = auth_header.removeprefix("Bearer ").strip()
    if token:
        try:
            payload = jwt_service.decode(token)
            # 吊销 access token
            access_jti = payload.get("jti")
            if access_jti:
                jwt_service.revoke(access_jti)
            # 吊销关联的 refresh token（access 中嵌入的 refresh_jti）
            refresh_jti = payload.get("refresh_jti")
            if refresh_jti:
                jwt_service.revoke(refresh_jti)
        except Exception:
            # 解码失败忽略（get_current_user 已校验过，此处兜底）
            pass
    return ok(message="已登出")


def _current_user_info(user: User) -> UserInfo:
    """当前用户信息（昵称、角色、头像、收款码）。"""
    roles = list(user.roles.keys())
    active = user.active_role.role_type if user.active_role else None
    metadata = user.metadata or {}
    return UserInfo(
        user_id=user.user_id,
        name=user.name,
        roles=roles,
        active_role=active,
        avatar_url=metadata.get("avatar_url"),
        payment_qr_url=metadata.get("payment_qr_url"),
    )


def _load_user(server: UMCPServer, current_user: User) -> User:
    """优先取仓储中的最新用户资料（改名后 token 内仍是旧昵称）。"""
    if server.user_repo is not None:
        stored = server.user_repo.find_by_id(current_user.user_id)
        if stored is not None:
            return stored
    return current_user


@router.get("/me", response_model=Envelope[UserInfo])
async def me(
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
) -> Envelope[UserInfo]:
    """返回当前用户信息。"""
    user = _load_user(server, current_user)
    return ok(_current_user_info(user))


@router.put("/me", response_model=Envelope[UserInfo])
async def update_me(
    req: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
) -> Envelope[UserInfo]:
    """修改当前用户昵称（订单详情等处展示的名称）。"""
    name = req.name.strip()
    if not name:
        raise ValidationError(message="昵称不能为空")
    if server.user_repo is None:
        raise IllegalStateError(message="用户仓储未注册")
    user = server.user_repo.find_by_id(current_user.user_id)
    if user is None:
        raise NotFoundError(message="用户不存在")
    user.name = name
    server.user_repo.save(user)
    # 清除认证缓存，避免下次登录仍拿到旧昵称
    provider = getattr(server, "auth_provider", None)
    invalidate = getattr(provider, "invalidate", None)
    phone = (user.metadata or {}).get("phone")
    if phone and callable(invalidate):
        invalidate(str(phone))
    logger.info("用户修改昵称 user_id=%s name=%s", user.user_id, name)
    return ok(_current_user_info(user))


class SwitchRoleRequest(BaseModel):
    role: str


@router.post("/switch-role", response_model=Envelope[TokenResponse])
async def switch_role(
    req: SwitchRoleRequest,
    current_user: User = Depends(get_current_user),
    jwt_service: JwtService = Depends(get_jwt_service),
) -> Envelope[TokenResponse]:
    """切换当前活动角色，返回新 token 对。"""
    try:
        current_user.switch_role(req.role)
    except ValueError as e:
        raise IllegalStateError(message=str(e)) from e
    tokens = jwt_service.issue(current_user)
    return ok(tokens)


@router.post("/change-password", response_model=Envelope)
async def change_password(
    req: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
    jwt_service: JwtService = Depends(get_jwt_service),
) -> Envelope:
    """修改当前用户密码。"""
    try:
        updated_user = server.auth_provider.change_password(
            current_user.user_id, req.old_password, req.new_password
        )
    except ValueError as e:
        raise InvalidCredentialError(message=str(e)) from e
    return ok(message="密码修改成功，下次登录时生效")


@router.post("/reset-password", response_model=Envelope)
async def reset_password(
    req: ResetPasswordRequest,
    server: UMCPServer = Depends(get_server),
) -> Envelope:
    """重置密码（无需旧密码，用于忘记密码场景）。

    严格认证模式下关闭：没有短信验证码校验时，任何知道手机号的人都能改密码，
    会造成账号被接管。核验身份后由运维在后台重置。
    """
    if getattr(server.auth_provider, "strict_auth", False):
        raise PermissionDeniedError(
            message="密码重置功能暂未开放，请联系客服 service@jishi100.online"
        )
    try:
        server.auth_provider.reset_password(req.phone, req.new_password)
    except ValueError as e:
        raise InvalidCredentialError(message=str(e)) from e
    return ok(message="密码重置成功，请使用新密码登录")


@router.post("/avatar", response_model=Envelope[dict])
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
    jwt_service: JwtService = Depends(get_jwt_service),
) -> Envelope[dict]:
    """上传当前用户头像（仅支持图片格式，最大 5MB）。"""
    # 验证文件类型
    content_type = file.content_type or ""
    logger.info("上传头像 user_id=%s content_type=%s", current_user.user_id, content_type)
    if not content_type.startswith("image/"):
        logger.info("头像文件类型校验失败 content_type=%s", content_type)
        raise InvalidCredentialError(message="仅支持图片文件")

    # 读取文件内容
    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        logger.info("头像文件大小超限 user_id=%s file_size=%d", current_user.user_id, len(raw))
        raise InvalidCredentialError(message="头像文件大小不能超过 5MB")

    # 生成唯一文件名
    ext = Path(file.filename or "avatar.png").suffix or ".png"
    filename = f"{uuid.uuid4().hex}{ext}"
    avatar_dir = _ensure_avatar_dir()
    filepath = avatar_dir / filename

    # 保存文件
    with open(filepath, "wb") as f:
        f.write(raw)
    logger.info("头像文件保存成功 filepath=%s filename=%s", str(filepath), filename)

    # 构建头像 URL
    avatar_url = f"/api/v1/uploads/avatars/{filename}"

    # 从仓储加载完整用户对象（包含 phone 等字段），确保 _by_phone 映射同步更新
    if server.user_repo:
        db_user = server.user_repo.find_by_id(current_user.user_id)
        if db_user is not None:
            if db_user.metadata is None:
                db_user.metadata = {}
            db_user.metadata["avatar_url"] = avatar_url
            server.user_repo.save(db_user)
            logger.info("用户仓储持久化成功 user_id=%s", current_user.user_id)
            current_user = db_user
        else:
            # 兜底：直接使用 current_user
            if current_user.metadata is None:
                current_user.metadata = {}
            current_user.metadata["avatar_url"] = avatar_url
            server.user_repo.save(current_user)
            logger.info("用户仓储持久化成功（兜底）user_id=%s", current_user.user_id)
    else:
        logger.info("用户仓储不可用，跳过持久化 user_id=%s", current_user.user_id)

    # 签发新 token（携带更新后的用户信息）
    tokens = jwt_service.issue(current_user)
    try:
        access_payload = jwt_service.decode(tokens["access_token"])
        logger.info("新令牌签发成功 access_jti=%s user_id=%s", access_payload.get("jti"), current_user.user_id)
    except Exception:
        logger.info("新令牌签发成功（解码 jti 失败）user_id=%s", current_user.user_id)
    return ok({
        "avatar_url": avatar_url,
        "access_token": tokens["access_token"],
        "refresh_token": tokens["refresh_token"],
        "token_type": tokens["token_type"],
        "expires_in": tokens["expires_in"],
    })


@router.post("/payment-qr", response_model=Envelope[dict])
async def upload_payment_qr(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    server: UMCPServer = Depends(get_server),
) -> Envelope[dict]:
    """上传司机收款码图片（微信/支付宝静态收款码，最大 5MB）。

    司机完成订单后向客户出示该收款码，客户扫码后由司机确认收款。
    """
    content_type = file.content_type or ""
    if not content_type.startswith("image/"):
        raise InvalidCredentialError(message="仅支持图片文件")
    raw = await file.read()
    if len(raw) > 5 * 1024 * 1024:
        raise InvalidCredentialError(message="收款码图片不能超过 5MB")
    if server.user_repo is None:
        raise IllegalStateError(message="用户仓储未注册")

    ext = Path(file.filename or "payment_qr.png").suffix or ".png"
    filename = f"{uuid.uuid4().hex}{ext}"
    PAYMENT_QR_DIR.mkdir(parents=True, exist_ok=True)
    with open(PAYMENT_QR_DIR / filename, "wb") as f:
        f.write(raw)
    qr_url = f"/api/v1/uploads/payment_qr/{filename}"

    user = server.user_repo.find_by_id(current_user.user_id)
    if user is None:
        raise NotFoundError(message="用户不存在")
    if user.metadata is None:
        user.metadata = {}
    user.metadata["payment_qr_url"] = qr_url
    server.user_repo.save(user)
    logger.info("司机上传收款码 user_id=%s url=%s", user.user_id, qr_url)
    return ok({"payment_qr_url": qr_url})
