"""测试邮件通知渠道。"""
from __future__ import annotations

import logging
import smtplib
from email import message_from_string
from email.header import decode_header, make_header

from umcp_core.shared.notification import EmailChannel, Notification


def _notification() -> Notification:
    return Notification(
        user_id="u1",
        event_type="TEST",
        title="测试邮件",
        body="这是一封测试邮件",
        channels=["EMAIL"],
    )


def _resolver(user_id: str) -> str:
    return {"u1": "user@example.com"}.get(user_id, "")


class _FakeSmtp:
    """记录调用过程的假 SMTP 客户端。"""

    instances: list[_FakeSmtp] = []

    def __init__(self, host: str, port: int, timeout: float = 10.0) -> None:
        self.host = host
        self.port = port
        self.timeout = timeout
        self.started_tls = False
        self.login_args: tuple[str, str] | None = None
        self.sent: list[tuple[str, list[str], str]] = []
        _FakeSmtp.instances.append(self)

    def __enter__(self) -> _FakeSmtp:
        return self

    def __exit__(self, *exc: object) -> None:
        return None

    def starttls(self) -> None:
        self.started_tls = True

    def login(self, username: str, password: str) -> None:
        self.login_args = (username, password)

    def sendmail(self, from_addr: str, to_addrs: list[str], message: str) -> None:
        self.sent.append((from_addr, to_addrs, message))


class TestEmailChannel:
    def test_channel_name(self):
        assert EmailChannel().name == "EMAIL"

    def test_dev_mode_logs(self, caplog):
        """未配置 SMTP_HOST 时只打日志，不抛异常。"""
        caplog.set_level(logging.INFO)
        channel = EmailChannel(email_resolver=_resolver)
        assert channel.is_production is False

        channel.send("u1", _notification())

        assert "[EMAIL][DEV]" in caplog.text
        assert "user@example.com" in caplog.text
        assert "测试邮件" in caplog.text

    def test_unresolved_email_skipped(self, caplog):
        """无法解析邮箱地址时跳过发送。"""
        caplog.set_level(logging.WARNING)
        channel = EmailChannel(email_resolver=_resolver)

        channel.send("u_unknown", _notification())

        assert "cannot resolve email" in caplog.text

    def test_production_requires_host_and_sender(self):
        """只有 host 没有发件人时不进入生产模式。"""
        assert EmailChannel(host="smtp.example.com").is_production is False
        assert EmailChannel(host="smtp.example.com", username="a@b.com").is_production is True

    def test_send_via_ssl(self, monkeypatch):
        """SSL 模式应登录并投递邮件，且正文包含 HTML 版本。"""
        _FakeSmtp.instances.clear()
        monkeypatch.setattr(smtplib, "SMTP_SSL", _FakeSmtp)

        channel = EmailChannel(
            host="smtp.example.com",
            username="service@example.com",
            password="secret",
            sender_name="即时百分百",
            email_resolver=_resolver,
        )
        channel.send("u1", _notification())

        client = _FakeSmtp.instances[-1]
        assert (client.host, client.port) == ("smtp.example.com", 465)
        assert client.login_args == ("service@example.com", "secret")
        assert client.started_tls is False
        from_addr, to_addrs, message = client.sent[-1]
        assert from_addr == "service@example.com"
        assert to_addrs == ["user@example.com"]
        parsed = message_from_string(message)
        assert str(make_header(decode_header(parsed["Subject"]))) == "测试邮件"
        assert "text/html" in message

    def test_send_via_starttls(self, monkeypatch):
        """STARTTLS 模式应调用 starttls 并使用 587 端口。"""
        _FakeSmtp.instances.clear()
        monkeypatch.setattr(smtplib, "SMTP", _FakeSmtp)

        channel = EmailChannel(
            host="smtp.example.com",
            username="service@example.com",
            password="secret",
            sender="noreply@example.com",
            security="starttls",
            email_resolver=_resolver,
        )
        channel.send("u1", _notification())

        client = _FakeSmtp.instances[-1]
        assert (client.host, client.port) == ("smtp.example.com", 587)
        assert client.started_tls is True
        assert client.sent[-1][0] == "noreply@example.com"

    def test_smtp_error_does_not_raise(self, monkeypatch, caplog):
        """SMTP 发送异常应记录日志但不影响业务主流程。"""
        caplog.set_level(logging.ERROR)

        class _BrokenSmtp(_FakeSmtp):
            def sendmail(self, from_addr, to_addrs, message):
                raise smtplib.SMTPException("boom")

        monkeypatch.setattr(smtplib, "SMTP_SSL", _BrokenSmtp)
        channel = EmailChannel(
            host="smtp.example.com",
            username="service@example.com",
            password="secret",
            email_resolver=_resolver,
        )
        channel.send("u1", _notification())

        assert "[EMAIL] send failed" in caplog.text
