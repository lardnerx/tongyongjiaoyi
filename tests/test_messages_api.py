"""验证站内信端点（会话创建、发送消息、未读数、权限、重启持久化）。"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from umcp_core.events.types import EventType
from umcp_core.server import UMCPServer
from umcp_core.transport.app import create_app
from umcp_core.transport.config import TransportConfig


@pytest.fixture
def app_client():
    server = UMCPServer()
    server.use_in_memory_repositories()
    config = TransportConfig(jwt_secret="test-secret")
    app = create_app(server, config)
    with TestClient(app) as client:
        yield client, server


def _register(client, phone: str, name: str) -> dict:
    """注册用户并返回请求头。"""
    resp = client.post(
        "/api/v1/auth/register",
        json={"phone": phone, "name": name, "role": "demander"},
    )
    assert resp.status_code == 200, resp.json()
    token = resp.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _me(client, headers) -> str:
    return client.get("/api/v1/auth/me", headers=headers).json()["data"]["user_id"]


def test_create_conversation_is_idempotent(app_client):
    """同一对用户重复创建会话应返回同一个会话。"""
    client, _ = app_client
    a = _register(client, "13900000301", "客户甲")
    b = _register(client, "13900000302", "司机乙")
    peer_id = _me(client, b)

    first = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": peer_id, "task_id": "task_001"},
        headers=a,
    )
    assert first.status_code == 200, first.json()
    conv_id = first.json()["data"]["conversation_id"]

    second = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": peer_id},
        headers=a,
    )
    assert second.json()["data"]["conversation_id"] == conv_id


def test_send_and_read_messages(app_client):
    """发送消息、对方未读数、读取后清零、双向回复。"""
    client, _ = app_client
    a = _register(client, "13900000311", "客户丙")
    b = _register(client, "13900000312", "司机丁")
    a_id = _me(client, a)
    b_id = _me(client, b)

    conv_id = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": b_id, "task_id": "task_002"},
        headers=a,
    ).json()["data"]["conversation_id"]

    sent = client.post(
        f"/api/v1/messages/conversations/{conv_id}/messages",
        json={"content": "师傅您好，我在小区南门"},
        headers=a,
    )
    assert sent.status_code == 200, sent.json()
    assert sent.json()["data"]["content"] == "师傅您好，我在小区南门"

    # 司机侧：会话列表显示对方与未读数
    convs = client.get("/api/v1/messages/conversations", headers=b).json()["data"]["items"]
    assert len(convs) == 1
    assert convs[0]["peer"]["user_id"] == a_id
    assert convs[0]["unread_count"] == 1
    assert convs[0]["last_message"]["content"] == "师傅您好，我在小区南门"
    assert convs[0]["task_id"] == "task_002"
    assert client.get("/api/v1/messages/unread-count", headers=b).json()["data"]["count"] == 1

    # 读取消息后未读清零
    msgs = client.get(
        f"/api/v1/messages/conversations/{conv_id}/messages", headers=b
    ).json()["data"]["items"]
    assert len(msgs) == 1
    assert client.get("/api/v1/messages/unread-count", headers=b).json()["data"]["count"] == 0

    # 司机回复，客户侧能收到
    reply = client.post(
        f"/api/v1/messages/conversations/{conv_id}/messages",
        json={"content": "收到，五分钟后到"},
        headers=b,
    )
    assert reply.status_code == 200
    # 客户尚未读取时，未读数为 1
    assert client.get("/api/v1/messages/unread-count", headers=a).json()["data"]["count"] == 1
    a_msgs = client.get(
        f"/api/v1/messages/conversations/{conv_id}/messages", headers=a
    ).json()["data"]["items"]
    assert [m["content"] for m in a_msgs] == ["师傅您好，我在小区南门", "收到，五分钟后到"]
    # 读取后未读清零
    assert client.get("/api/v1/messages/unread-count", headers=a).json()["data"]["count"] == 0


def test_non_participant_cannot_access(app_client):
    """非会话参与方不能读取或发送消息。"""
    client, _ = app_client
    a = _register(client, "13900000321", "客户戊")
    b = _register(client, "13900000322", "司机己")
    c = _register(client, "13900000323", "路人庚")
    conv_id = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": _me(client, b)},
        headers=a,
    ).json()["data"]["conversation_id"]

    read = client.get(
        f"/api/v1/messages/conversations/{conv_id}/messages", headers=c
    )
    assert read.status_code == 403

    send = client.post(
        f"/api/v1/messages/conversations/{conv_id}/messages",
        json={"content": "陌生人消息"},
        headers=c,
    )
    assert send.status_code == 403


def test_empty_or_too_long_content_rejected(app_client):
    """空消息或超长消息被拒绝。"""
    client, _ = app_client
    a = _register(client, "13900000331", "客户辛")
    b = _register(client, "13900000332", "司机壬")
    conv_id = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": _me(client, b)},
        headers=a,
    ).json()["data"]["conversation_id"]

    empty = client.post(
        f"/api/v1/messages/conversations/{conv_id}/messages",
        json={"content": "   "},
        headers=a,
    )
    assert empty.status_code == 422

    too_long = client.post(
        f"/api/v1/messages/conversations/{conv_id}/messages",
        json={"content": "啊" * 1001},
        headers=a,
    )
    assert too_long.status_code == 422


def test_cannot_create_conversation_with_self(app_client):
    """不能和自己创建会话。"""
    client, _ = app_client
    a = _register(client, "13900000341", "客户癸")
    resp = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": _me(client, a)},
        headers=a,
    )
    assert resp.status_code == 409


def test_send_message_publishes_ws_event(app_client):
    """发送消息发布 MESSAGE_CREATED 事件，payload 指向接收方。"""
    client, server = app_client
    a = _register(client, "13900000351", "客户子")
    b = _register(client, "13900000352", "司机丑")
    b_id = _me(client, b)
    conv_id = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": b_id},
        headers=a,
    ).json()["data"]["conversation_id"]

    received: list = []
    server.event_bus.subscribe(EventType.MESSAGE_CREATED, received.append)
    client.post(
        f"/api/v1/messages/conversations/{conv_id}/messages",
        json={"content": "已到楼下"},
        headers=a,
    )
    assert len(received) == 1
    payload = received[0].payload
    assert payload["conversation_id"] == conv_id
    assert payload["user_id"] == b_id
    assert payload["preview"] == "已到楼下"


def test_messages_stored_in_repository(app_client):
    """消息写入 server.message_repo（生产为数据库表），不再依赖路由模块内存变量。"""
    client, server = app_client
    a = _register(client, "13900000361", "客户寅")
    b = _register(client, "13900000362", "司机卯")
    a_id = _me(client, a)
    conv_id = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": _me(client, b)},
        headers=a,
    ).json()["data"]["conversation_id"]

    client.post(
        f"/api/v1/messages/conversations/{conv_id}/messages",
        json={"content": "仓储落库检查"},
        headers=a,
    )

    assert server.message_repo is not None
    convs = server.message_repo.list_conversations(a_id)
    assert len(convs) == 1
    assert convs[0]["conversation_id"] == conv_id
    assert convs[0]["last_message"]["content"] == "仓储落库检查"


def test_messages_survive_service_restart(app_client):
    """换一个 server/app 实例（共享仓储，模拟数据库）后历史消息仍在。"""
    client, server = app_client
    a = _register(client, "13900000371", "客户辰")
    b = _register(client, "13900000372", "司机巳")
    conv_id = client.post(
        "/api/v1/messages/conversations",
        json={"peer_user_id": _me(client, b)},
        headers=a,
    ).json()["data"]["conversation_id"]
    client.post(
        f"/api/v1/messages/conversations/{conv_id}/messages",
        json={"content": "重启前的消息"},
        headers=a,
    )

    # 模拟服务重启：新 server 复用同一仓储（数据库不随进程重启丢失）
    restarted = UMCPServer()
    restarted.use_in_memory_repositories()
    restarted.user_repo = server.user_repo
    restarted.message_repo = server.message_repo
    app = create_app(restarted, TransportConfig(jwt_secret="test-secret"))
    with TestClient(app) as client2:
        convs = client2.get(
            "/api/v1/messages/conversations", headers=b
        ).json()["data"]["items"]
        assert len(convs) == 1
        assert convs[0]["conversation_id"] == conv_id
        assert convs[0]["last_message"]["content"] == "重启前的消息"
        assert convs[0]["unread_count"] == 1
