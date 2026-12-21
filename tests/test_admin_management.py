"""后台用户管理与订单管理测试。"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client_and_server():
    from umcp_core.server import UMCPServer
    from umcp_core.transport.app import create_app
    from umcp_core.transport.config import TransportConfig

    server = UMCPServer()
    server.use_in_memory_repositories()
    # 与生产一致：严格认证，未注册手机号不能自动建号
    server.auth_provider.strict_auth = True
    server.load_plugin("escort_driving")
    app = create_app(server, TransportConfig(jwt_secret="test-secret"))
    with TestClient(app) as client:
        yield client, server


def _headers(user_id: str, *, roles: list[str] | None = None) -> dict[str, str]:
    from umcp_core.transport.auth import (
        JwtService,
        _ClaimsAdmin,
        _ClaimsDemander,
        _ClaimsSupplier,
        _ClaimsUser,
    )

    jwt = JwtService("test-secret")
    user = _ClaimsUser(user_id=user_id, name=f"用户{user_id}")
    for role in roles or ["demander"]:
        if role == "admin":
            user.add_role(_ClaimsAdmin())
        elif role == "supplier":
            user.add_role(_ClaimsSupplier())
            user.switch_role("supplier")
        else:
            user.add_role(_ClaimsDemander())
    tokens = jwt.issue(user)
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _register(client, phone: str, name: str, password: str, role: str = "demander"):
    body = {"phone": phone, "name": name, "password": password, "role": role}
    if role == "supplier":
        # 司机注册需提交完整资料（身份/车辆/证件）
        body.update(
            {
                "real_name": name,
                "gender": "male",
                "birth_month": "1985-06",
                "plate_no": "粤B12345",
                "license_issue_month": "2008-09",
                "car_model": "丰田卡罗拉 1.8L",
                "vehicle_use_month": "2020-05",
                "region": "深圳",
                "driving_license_url": "/api/v1/uploads/driver_docs/test_driving.png",
                "vehicle_license_url": "/api/v1/uploads/driver_docs/test_vehicle.png",
                "ride_hailing_license_url": "/api/v1/uploads/driver_docs/test_ride.png",
            }
        )
    resp = client.post("/api/v1/auth/register", json=body)
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]


def _login(client, phone: str, password: str):
    return client.post(
        "/api/v1/auth/login",
        json={"credential_type": "phone", "token": phone, "password": password},
    )


def _create_order(client, *, service_type: str | None = None, demander_id: str = "u1"):
    body = {
        "demander_id": demander_id,
        "domain_tag": "escort",
        "origin_lat": 39.9,
        "origin_lng": 116.4,
        "origin_address": "北京市朝阳区测试路 1 号",
        "car_type": "economy",
        "required_skills": [],
        "duration_hours": 1,
        "order_type": "REALTIME",
    }
    if service_type:
        body["service_type"] = service_type
    resp = client.post(
        "/api/v1/escort/orders", json=body, headers=_headers(demander_id)
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]


# ---------- 用户管理 ----------


def test_admin_list_users_with_filters(client_and_server):
    """后台可查看全部用户，并按关键词/角色/状态过滤。"""
    client, _ = client_and_server
    _register(client, "13800000001", "张三", "pass1234", role="demander")
    _register(client, "13800000002", "李四", "pass1234", role="supplier")
    admin = _headers("admin1", roles=["admin"])

    resp = client.get("/api/v1/admin/users", headers=admin)
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["total"] >= 2
    zhang = next(item for item in data["items"] if item["name"] == "张三")
    assert zhang["phone"] == "13800000001"
    assert "demander" in zhang["roles"]
    assert zhang["disabled"] is False
    assert zhang["created_at"]

    # 关键词搜索
    resp = client.get(
        "/api/v1/admin/users", params={"keyword": "李四"}, headers=admin
    )
    names = [item["name"] for item in resp.json()["data"]["items"]]
    assert names == ["李四"]

    # 角色过滤
    resp = client.get(
        "/api/v1/admin/users", params={"role": "supplier"}, headers=admin
    )
    roles = [item["roles"] for item in resp.json()["data"]["items"]]
    assert roles and all("supplier" in item for item in roles)


def test_admin_disable_user_blocks_login_and_reset_password(client_and_server):
    """禁用后无法登录；启用后恢复；重置密码后新密码生效。"""
    client, server = client_and_server
    tokens = _register(client, "13800000003", "王五", "oldpass1")
    admin = _headers("admin1", roles=["admin"])
    user_id = server.user_repo.find_by_phone("13800000003").user_id
    assert tokens["access_token"]

    # 登录正常
    assert _login(client, "13800000003", "oldpass1").status_code == 200

    # 禁用
    resp = client.put(
        f"/api/v1/admin/users/{user_id}/status",
        json={"disabled": True},
        headers=admin,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["disabled"] is True
    blocked = _login(client, "13800000003", "oldpass1")
    assert blocked.status_code == 401
    assert "禁用" in blocked.json()["message"]

    # 启用
    resp = client.put(
        f"/api/v1/admin/users/{user_id}/status",
        json={"disabled": False},
        headers=admin,
    )
    assert resp.status_code == 200
    assert _login(client, "13800000003", "oldpass1").status_code == 200

    # 重置密码
    resp = client.post(
        f"/api/v1/admin/users/{user_id}/reset-password",
        json={"new_password": "newpass1"},
        headers=admin,
    )
    assert resp.status_code == 200, resp.text
    assert _login(client, "13800000003", "oldpass1").status_code == 401
    assert _login(client, "13800000003", "newpass1").status_code == 200


def test_admin_users_requires_admin(client_and_server):
    """非管理员不能访问用户管理接口。"""
    client, _ = client_and_server
    assert client.get("/api/v1/admin/users", headers=_headers("u1")).status_code == 403


# ---------- 订单管理 ----------


def test_admin_list_orders_with_filters(client_and_server):
    """后台订单列表支持状态/类型/关键词筛选并返回状态统计。"""
    client, _ = client_and_server
    escort = _create_order(client)
    service = _create_order(client, service_type="vehicle_care", demander_id="u2")
    admin = _headers("admin1", roles=["admin"])

    resp = client.get("/api/v1/admin/escort/orders", headers=admin)
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    ids = {item["task_id"] for item in data["items"]}
    assert {escort["task_id"], service["task_id"]} <= ids
    assert data["status_counts"]["published"] >= 2

    # 服务类型过滤
    resp = client.get(
        "/api/v1/admin/escort/orders",
        params={"service_type": "vehicle_care"},
        headers=admin,
    )
    items = resp.json()["data"]["items"]
    assert [item["task_id"] for item in items] == [service["task_id"]]

    # 关键词（订单号）搜索
    resp = client.get(
        "/api/v1/admin/escort/orders",
        params={"keyword": escort["order_no"]},
        headers=admin,
    )
    items = resp.json()["data"]["items"]
    assert [item["task_id"] for item in items] == [escort["task_id"]]

    # 详情
    resp = client.get(
        f"/api/v1/admin/escort/orders/{escort['task_id']}", headers=admin
    )
    assert resp.status_code == 200
    detail = resp.json()["data"]
    assert detail["demander_id"] == "u1"
    assert "deal" in detail


def test_admin_force_cancel_order(client_and_server):
    """管理员可强制取消未开始履约的订单，重复调用幂等。"""
    client, server = client_and_server
    order = _create_order(client)
    task_id = order["task_id"]
    admin = _headers("admin1", roles=["admin"])

    resp = client.post(f"/api/v1/admin/escort/orders/{task_id}/cancel", headers=admin)
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["status"] == "cancelled"
    task = server.task_repo.find_by_id(task_id)
    assert task.structured_fields["cancelled_by"] == "admin1"

    # 幂等
    resp = client.post(f"/api/v1/admin/escort/orders/{task_id}/cancel", headers=admin)
    assert resp.status_code == 200
    assert resp.json()["data"]["status"] == "cancelled"

    # 筛选已取消
    resp = client.get(
        "/api/v1/admin/escort/orders",
        params={"status": "cancelled"},
        headers=admin,
    )
    assert task_id in [item["task_id"] for item in resp.json()["data"]["items"]]


def test_admin_orders_requires_admin(client_and_server):
    """非管理员不能访问订单管理接口。"""
    client, _ = client_and_server
    assert (
        client.get("/api/v1/admin/escort/orders", headers=_headers("u1")).status_code
        == 403
    )


# ---------- 管理员账号 ----------


def test_seed_admin_account_and_login(client_and_server):
    """环境变量引导的管理员可登录，且 JWT 中带 admin 角色。"""
    client, server = client_and_server
    from umcp_core.transport.admin_bootstrap import ensure_admin_account

    assert ensure_admin_account(server, "13900000001", "admin1234", "平台管理员")
    # 幂等：重复调用不重置密码
    assert ensure_admin_account(server, "13900000001", "otherpass", "平台管理员") is False

    user = server.user_repo.find_by_phone("13900000001")
    assert user is not None and "admin" in user.roles

    resp = _login(client, "13900000001", "admin1234")
    assert resp.status_code == 200, resp.text
    token = resp.json()["data"]["access_token"]
    me = client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert me.status_code == 200
    assert "admin" in me.json()["data"]["roles"]


def test_admin_update_own_account(client_and_server):
    """管理员可修改昵称、登录手机号与密码，修改后需用新凭据登录。"""
    client, server = client_and_server
    from umcp_core.transport.admin_bootstrap import ensure_admin_account

    ensure_admin_account(server, "13900000002", "admin1234", "管理员")
    user = server.user_repo.find_by_phone("13900000002")
    headers = _headers(user.user_id, roles=["admin"])

    # 当前密码错误
    bad = client.put(
        "/api/v1/admin/account",
        json={"current_password": "wrongpass", "name": "新昵称"},
        headers=headers,
    )
    assert bad.status_code == 422

    # 修改昵称、手机号与密码
    resp = client.put(
        "/api/v1/admin/account",
        json={
            "name": "新管理员",
            "phone": "13900000003",
            "current_password": "admin1234",
            "new_password": "newadmin1",
        },
        headers=headers,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["name"] == "新管理员"
    assert resp.json()["data"]["phone"] == "13900000003"

    assert _login(client, "13900000002", "admin1234").status_code == 401
    assert _login(client, "13900000003", "newadmin1").status_code == 200

    # 非管理员不可访问账号接口
    assert (
        client.get("/api/v1/admin/account", headers=_headers("u1")).status_code == 403
    )
