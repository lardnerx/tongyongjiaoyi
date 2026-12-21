"""注册短信验证码：发送、校验与注册流程。

短信验证码仅用于注册；未配置短信服务商时注册接口跳过校验（由其它测试覆盖）。
"""

from __future__ import annotations

import time

import pytest
from fastapi.testclient import TestClient

from umcp_core.server import UMCPServer
from umcp_core.transport import sms_code
from umcp_core.transport.app import create_app
from umcp_core.transport.config import TransportConfig

PHONE = "13900000801"


@pytest.fixture
def sms_app(monkeypatch):
    """配置了短信服务商的应用；短信投递被替换为记录列表，避免真实请求。"""
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(
        sms_code, "_deliver", lambda phone, code, config: sent.append((phone, code))
    )
    sms_code.reset_code_store()
    server = UMCPServer()
    server.use_in_memory_repositories()
    config = TransportConfig(
        jwt_secret="test-secret",
        sms_api_id="test-id",
        sms_api_key="test-key",
    )
    app = create_app(server, config)
    with TestClient(app) as client:
        yield client, sent
    sms_code.reset_code_store()


def _send_code(client, phone: str = PHONE):
    return client.post("/api/v1/auth/sms-code", json={"phone": phone})


def _register(client, verify_code: str = "", phone: str = PHONE):
    return client.post(
        "/api/v1/auth/register",
        json={
            "phone": phone,
            "name": "短信注册用户",
            "password": "pass123456",
            "role": "demander",
            "verify_code": verify_code,
        },
    )


def test_send_code_returns_expiry_and_delivers(sms_app):
    """发送验证码应调用短信投递，并返回有效期信息。"""
    client, sent = sms_app
    resp = _send_code(client)

    assert resp.status_code == 200, resp.json()
    data = resp.json()["data"]
    assert data["expires_in"] == sms_code.CODE_TTL_SECONDS
    assert data["resend_after"] == sms_code.RESEND_INTERVAL_SECONDS
    assert len(sent) == 1
    phone, code = sent[0]
    assert phone == PHONE
    assert len(code) == 6 and code.isdigit()
    assert sms_code.peek_code(PHONE) == code


def test_register_requires_code(sms_app):
    """配置短信服务商后，缺失验证码不能注册。"""
    client, _ = sms_app
    resp = _register(client)
    assert resp.status_code == 401
    assert "验证码" in resp.json()["message"]


def test_register_with_wrong_code_rejected(sms_app):
    """验证码错误无法注册。"""
    client, _ = sms_app
    _send_code(client)
    resp = _register(client, verify_code="000000")
    assert resp.status_code == 401
    assert "验证码错误" in resp.json()["message"]


def test_register_with_correct_code_succeeds(sms_app):
    """验证码正确时注册成功并返回 token。"""
    client, sent = sms_app
    _send_code(client)
    code = sent[0][1]

    resp = _register(client, verify_code=code)
    assert resp.status_code == 200, resp.json()
    assert resp.json()["data"]["access_token"]


def test_expired_code_rejected(sms_app):
    """过期验证码不能注册。"""
    client, sent = sms_app
    _send_code(client)
    with sms_code._lock:
        sms_code._entries[PHONE].expires_at = time.time() - 1

    resp = _register(client, verify_code=sent[0][1])
    assert resp.status_code == 401
    assert "已过期" in resp.json()["message"]


def test_resend_within_60s_rejected(sms_app):
    """60 秒内重复发送验证码被拒绝。"""
    client, _ = sms_app
    assert _send_code(client).status_code == 200
    second = _send_code(client)
    assert second.status_code == 422
    assert "秒后再试" in second.json()["message"]


def test_sms_code_rejects_registered_phone(sms_app):
    """已注册手机号不再发送注册验证码。"""
    client, sent = sms_app
    _send_code(client)
    assert _register(client, verify_code=sent[0][1]).status_code == 200

    resp = _send_code(client)
    assert resp.status_code == 422
    assert "已注册" in resp.json()["message"]


def test_verify_code_single_use_and_attempt_limit(monkeypatch):
    """验证码一次性使用；连续输错达到上限后失效。"""
    sms_code.reset_code_store()
    config = TransportConfig(jwt_secret="test-secret")
    monkeypatch.setattr(sms_code, "_deliver", lambda phone, code, config: None)

    sms_code.send_register_code(PHONE, config)
    code = sms_code.peek_code(PHONE)
    sms_code.verify_register_code(PHONE, code)
    with pytest.raises(ValueError):
        sms_code.verify_register_code(PHONE, code)

    # 重新获取后连续输错，达到上限即作废
    sms_code.send_register_code(PHONE, config)
    for _ in range(sms_code.MAX_VERIFY_ATTEMPTS - 1):
        with pytest.raises(ValueError, match="验证码错误"):
            sms_code.verify_register_code(PHONE, "000000")
    with pytest.raises(ValueError, match="次数过多"):
        sms_code.verify_register_code(PHONE, "000000")
    assert sms_code.peek_code(PHONE) is None
