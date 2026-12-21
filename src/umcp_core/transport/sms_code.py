"""注册短信验证码：生成、发送与校验。

短信验证码仅用于注册；登录、找回密码不使用短信验证码。
未配置短信服务商（开发/测试环境）时不发送真实短信，验证码输出到日志，
且注册接口跳过验证码校验，避免本地开发被阻塞。
"""

from __future__ import annotations

import logging
import random
import threading
import time
from dataclasses import dataclass

from umcp_core.shared.notification.sms_channel import SmsChannel, SmsSendError
from umcp_core.transport.config import TransportConfig

logger = logging.getLogger(__name__)

# 验证码有效期与重发间隔
CODE_TTL_SECONDS = 300
RESEND_INTERVAL_SECONDS = 60
MAX_VERIFY_ATTEMPTS = 5


@dataclass
class _CodeEntry:
    """一条验证码记录。"""

    code: str
    expires_at: float
    sent_at: float
    attempts: int = 0


# 手机号 -> 验证码记录（进程内存即可：验证码本身短期有效）
_entries: dict[str, _CodeEntry] = {}
_lock = threading.Lock()


def reset_code_store() -> None:
    """清空验证码存储（测试用）。"""
    with _lock:
        _entries.clear()


def sms_configured(config: TransportConfig) -> bool:
    """是否配置了短信服务商（生产环境启用注册验证码校验）。"""
    ihuyi_ready = bool(config.sms_api_id and config.sms_api_key)
    aliyun_ready = bool(
        config.sms_access_key_id
        and config.sms_access_key_secret
        and config.sms_sign_name
        and config.sms_template_code
    )
    return ihuyi_ready or aliyun_ready


def peek_code(phone: str) -> str | None:
    """读取当前验证码（测试与开发辅助用）。"""
    with _lock:
        entry = _entries.get(phone)
        return entry.code if entry else None


def _build_channel(config: TransportConfig) -> SmsChannel:
    """按配置构造短信渠道（互亿无线优先，阿里云兜底）。"""
    if config.sms_api_id and config.sms_api_key:
        return SmsChannel(
            provider="ihuyi",
            api_id=config.sms_api_id,
            api_key=config.sms_api_key,
            sign=config.sms_sign,
        )
    return SmsChannel(
        provider="aliyun",
        access_key_id=config.sms_access_key_id,
        access_key_secret=config.sms_access_key_secret,
        sign_name=config.sms_sign_name,
        template_code=config.sms_template_code,
    )


def _deliver(phone: str, code: str, config: TransportConfig) -> None:
    """发送验证码短信；未配置服务商时输出日志。"""
    if not sms_configured(config):
        logger.warning(
            "[SMS][DEV] 注册验证码 phone=%s code=%s（未配置短信服务商，仅开发环境）",
            phone,
            code,
        )
        return
    _build_channel(config).send_code(phone, code, ttl_minutes=CODE_TTL_SECONDS // 60)


def send_register_code(phone: str, config: TransportConfig) -> dict:
    """生成并发送注册验证码，返回有效期信息。"""
    now = time.time()
    with _lock:
        entry = _entries.get(phone)
        if entry is not None and now - entry.sent_at < RESEND_INTERVAL_SECONDS:
            wait = int(RESEND_INTERVAL_SECONDS - (now - entry.sent_at)) + 1
            raise ValueError(f"验证码已发送，请 {wait} 秒后再试")
        code = f"{random.SystemRandom().randint(0, 999999):06d}"
        _entries[phone] = _CodeEntry(
            code=code,
            expires_at=now + CODE_TTL_SECONDS,
            sent_at=now,
        )

    try:
        _deliver(phone, code, config)
    except SmsSendError as e:
        # 发送失败时撤销记录，允许用户立即重试
        with _lock:
            _entries.pop(phone, None)
        raise ValueError(str(e)) from e

    return {
        "expires_in": CODE_TTL_SECONDS,
        "resend_after": RESEND_INTERVAL_SECONDS,
    }


def verify_register_code(phone: str, code: str) -> None:
    """校验注册验证码，失败抛 ValueError；校验通过后验证码立即失效。"""
    now = time.time()
    with _lock:
        entry = _entries.get(phone)
        if entry is None:
            raise ValueError("请先获取短信验证码")
        if entry.expires_at < now:
            _entries.pop(phone, None)
            raise ValueError("验证码已过期，请重新获取")
        if entry.code != code:
            entry.attempts += 1
            if entry.attempts >= MAX_VERIFY_ATTEMPTS:
                _entries.pop(phone, None)
                raise ValueError("验证码错误次数过多，请重新获取")
            raise ValueError("验证码错误")
        _entries.pop(phone, None)
