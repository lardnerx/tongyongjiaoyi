"""邮件通知渠道。

使用标准库 smtplib 发送邮件，无需额外依赖。
支持 SSL（465）与 STARTTLS（587/25）两种加密方式。

未配置 SMTP_HOST 时降级到控制台输出（开发模式），
便于本地联调而不误发真实邮件。

环境变量（通过 TransportConfig 传入）：
    - SMTP_HOST：SMTP 服务器地址，如 smtp.exmail.qq.com
    - SMTP_PORT：端口，SSL 默认 465，STARTTLS 默认 587
    - SMTP_USER：登录账号
    - SMTP_PASSWORD：登录密码或授权码
    - SMTP_FROM：发件人地址，缺省回退到 SMTP_USER
    - SMTP_FROM_NAME：发件人显示名称
    - SMTP_SECURITY：ssl / starttls / none
    - SMTP_TIMEOUT：发送超时秒数
"""
from __future__ import annotations

import logging
import smtplib
from collections.abc import Callable
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr, formatdate, make_msgid

from umcp_core.shared.notification.base import Notification, NotificationChannel

logger = logging.getLogger(__name__)

# 默认加密方式与端口
_SECURITY_SSL = "ssl"
_SECURITY_STARTTLS = "starttls"
_SECURITY_NONE = "none"
_SECURITY_CHOICES = {_SECURITY_SSL, _SECURITY_STARTTLS, _SECURITY_NONE}

_DEFAULT_PORTS = {
    _SECURITY_SSL: 465,
    _SECURITY_STARTTLS: 587,
    _SECURITY_NONE: 25,
}


class EmailChannel(NotificationChannel):
    """邮件通知渠道。

    Args:
        host: SMTP 服务器地址，为空时进入开发模式（仅打日志）
        port: SMTP 端口，为 0 时按加密方式取默认端口
        username: SMTP 登录账号
        password: SMTP 登录密码或授权码
        sender: 发件人地址，为空时回退到 username
        sender_name: 发件人显示名称
        security: 加密方式，ssl / starttls / none
        timeout: 连接与发送超时秒数
        email_resolver: 将 user_id 解析为邮箱地址的函数，签名 (user_id) -> str
    """

    def __init__(
        self,
        host: str = "",
        port: int = 0,
        username: str = "",
        password: str = "",
        sender: str = "",
        sender_name: str = "",
        security: str = _SECURITY_SSL,
        timeout: float = 10.0,
        email_resolver: Callable[[str], str] | None = None,
    ) -> None:
        self._host = host.strip()
        self._security = security.strip().lower()
        if self._security not in _SECURITY_CHOICES:
            logger.warning("[EMAIL] 未知加密方式 %s，回退为 ssl", security)
            self._security = _SECURITY_SSL
        self._port = int(port) if port else _DEFAULT_PORTS[self._security]
        self._username = username
        self._password = password
        self._sender = (sender or username).strip()
        self._sender_name = sender_name
        self._timeout = timeout
        self._email_resolver = email_resolver

        # 有 SMTP 地址且能确定发件人时才算生产模式
        self._production = bool(self._host and self._sender)

        logger.info(
            "[EMAIL_CHANNEL] init: host=%s port=%s security=%s production=%s",
            self._host or "-", self._port, self._security, self._production,
        )

    @property
    def name(self) -> str:
        return "EMAIL"

    @property
    def is_production(self) -> bool:
        """是否处于真实发信模式。"""
        return self._production

    def send(self, user_id: str, notification: Notification) -> None:
        """发送邮件通知。

        需要 email_resolver 将 user_id 解析为邮箱地址。
        无法解析时静默跳过，避免影响业务主流程。
        """
        email = self._resolve_email(user_id)
        if not email:
            logger.warning("[EMAIL] cannot resolve email for user_id=%s, skip", user_id)
            return

        if self._production:
            self._send_via_smtp(email, notification)
        else:
            self._send_via_console(email, user_id, notification)

    def _resolve_email(self, user_id: str) -> str:
        """将 user_id 解析为邮箱地址。"""
        if self._email_resolver is None:
            return ""
        try:
            email = self._email_resolver(user_id)
            return email.strip() if email else ""
        except Exception as e:
            logger.error("[EMAIL] email resolver failed: user_id=%s error=%s", user_id, e)
            return ""

    def _build_message(self, email: str, notification: Notification) -> MIMEMultipart:
        """构建多部分邮件（纯文本 + HTML）。"""
        message = MIMEMultipart("alternative")
        message["Subject"] = notification.title
        message["From"] = (
            formataddr((self._sender_name, self._sender))
            if self._sender_name
            else self._sender
        )
        message["To"] = email
        message["Date"] = formatdate(localtime=True)
        message["Message-ID"] = make_msgid()

        text = notification.body or notification.title
        message.attach(MIMEText(text, "plain", "utf-8"))

        html = (
            "<div style=\"font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;"
            "font-size:14px;line-height:1.7;color:#1f2937\">"
            f"<h2 style=\"margin:0 0 12px;font-size:18px\">{notification.title}</h2>"
            f"<p style=\"margin:0\">{text.replace(chr(10), '<br />')}</p>"
            "</div>"
        )
        message.attach(MIMEText(html, "html", "utf-8"))
        return message

    def _send_via_smtp(self, email: str, notification: Notification) -> None:
        """生产模式：通过 SMTP 发送邮件。"""
        message = self._build_message(email, notification)
        try:
            if self._security == _SECURITY_SSL:
                client: smtplib.SMTP = smtplib.SMTP_SSL(
                    self._host, self._port, timeout=self._timeout
                )
            else:
                client = smtplib.SMTP(self._host, self._port, timeout=self._timeout)
            with client:
                if self._security == _SECURITY_STARTTLS:
                    client.starttls()
                if self._username:
                    client.login(self._username, self._password)
                client.sendmail(self._sender, [email], message.as_string())
            logger.info(
                "[EMAIL] sent: to=%s event=%s subject=%s",
                email, notification.event_type, notification.title,
            )
        except Exception as e:
            logger.error("[EMAIL] send failed: to=%s error=%s", email, e)

    def _send_via_console(self, email: str, user_id: str, notification: Notification) -> None:
        """开发模式：控制台输出。"""
        logger.info(
            "[EMAIL][DEV] to=%s user=%s event=%s title=%s body=%s",
            email, user_id, notification.event_type,
            notification.title, notification.body,
        )
