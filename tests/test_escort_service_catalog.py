"""服务类型后台管理与司机业务偏好测试。"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client_and_server():
    from umcp_core.layers.l1 import PhoneAuthProvider
    from umcp_core.server import UMCPServer
    from umcp_core.transport.app import create_app
    from umcp_core.transport.config import TransportConfig

    server = UMCPServer()
    server.use_in_memory_repositories()
    server.set_auth_provider(PhoneAuthProvider())
    server.load_plugin("escort_driving")
    app = create_app(server, TransportConfig(jwt_secret="test-secret"))
    with TestClient(app) as client:
        yield client, server


def _headers(user_id: str, *, roles: list[str] | None = None) -> dict[str, str]:
    """生成指定角色的请求头。"""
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


def _create_service_order(client, service_type: str) -> str:
    resp = client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "u1",
            "domain_tag": "escort",
            "origin_lat": 39.9,
            "origin_lng": 116.4,
            "origin_address": "测试地址",
            "car_type": "",
            "required_skills": [],
            "duration_hours": 1,
            "order_type": "REALTIME",
            "service_type": service_type,
        },
        headers=_headers("u1"),
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]["task_id"]


def _create_escort_order(client) -> str:
    resp = client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "u1",
            "domain_tag": "escort",
            "origin_lat": 39.9,
            "origin_lng": 116.4,
            "origin_address": "测试地址",
            "car_type": "economy",
            "required_skills": [],
            "duration_hours": 1,
            "order_type": "REALTIME",
        },
        headers=_headers("u1"),
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]["task_id"]


def test_admin_service_catalog_crud(client_and_server):
    """后台新增/修改/删除服务类型，用户端目录随之变化。"""
    client, server = client_and_server
    admin = _headers("admin1", roles=["admin"])

    # 新增
    created = client.post(
        "/api/v1/admin/escort/services",
        json={
            "name": "代客泊车",
            "price": 88,
            "description": "商场代客泊车",
            "items": ["商场泊车", "酒店泊车"],
        },
        headers=admin,
    )
    assert created.status_code == 200, created.text
    code = created.json()["data"]["code"]
    assert created.json()["data"]["item_options"] == ["商场泊车", "酒店泊车"]

    # 用户端可看到新服务，并可按该类型下单
    catalog = client.get(
        "/api/v1/escort/services", headers=_headers("u1")
    ).json()["data"]
    assert any(item["code"] == code and item["unit_price"] == 88 for item in catalog)
    task_id = _create_service_order(client, code)
    assert server.task_repo.find_by_id(task_id) is not None

    # 修改名称与价格
    updated = client.put(
        f"/api/v1/admin/escort/services/{code}",
        json={
            "name": "代客泊车服务",
            "price": 128,
            "description": "商场代客泊车",
            "items": ["商场泊车"],
        },
        headers=admin,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["data"]["name"] == "代客泊车服务"
    assert updated.json()["data"]["unit_price"] == 128

    # 删除（下架）：用户端不可见、不可下单
    deleted = client.delete(f"/api/v1/admin/escort/services/{code}", headers=admin)
    assert deleted.status_code == 200, deleted.text
    catalog = client.get(
        "/api/v1/escort/services", headers=_headers("u1")
    ).json()["data"]
    assert all(item["code"] != code for item in catalog)
    rejected = client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "u1",
            "domain_tag": "escort",
            "origin_lat": 39.9,
            "origin_lng": 116.4,
            "car_type": "",
            "required_skills": [],
            "duration_hours": 1,
            "order_type": "REALTIME",
            "service_type": code,
        },
        headers=_headers("u1"),
    )
    assert rejected.status_code == 422

    # 恢复：重新可见
    restored = client.post(
        f"/api/v1/admin/escort/services/{code}/restore", headers=admin
    )
    assert restored.status_code == 200, restored.text
    catalog = client.get(
        "/api/v1/escort/services", headers=_headers("u1")
    ).json()["data"]
    assert any(item["code"] == code for item in catalog)


def test_admin_service_catalog_requires_admin(client_and_server):
    """非管理员不能操作服务类型目录。"""
    client, _ = client_and_server
    resp = client.post(
        "/api/v1/admin/escort/services",
        json={"name": "越权服务", "price": 10, "items": []},
        headers=_headers("u1"),
    )
    assert resp.status_code == 403


def test_coach_preferences_filter_available_orders(client_and_server):
    """司机勾选业务后，抢单大厅只返回对应业务的订单。"""
    client, server = client_and_server
    from umcp_core.transport.auth import _ClaimsUser

    server.user_repo.save(_ClaimsUser(user_id="coach_1", name="司机一"))
    supplier = _headers("coach_1", roles=["supplier"])

    escort_task = _create_escort_order(client)
    care_task = _create_service_order(client, "vehicle_care")
    agency_task = _create_service_order(client, "vehicle_agency")

    # 未设置偏好：返回全部
    hall = client.get("/api/v1/escort/orders/available", headers=supplier)
    ids = {item["task_id"] for item in hall.json()["data"]}
    assert {escort_task, care_task, agency_task} <= ids

    # 只勾选车辆养护
    saved = client.put(
        "/api/v1/escort/coach/preferences",
        json={"service_types": ["vehicle_care"]},
        headers=supplier,
    )
    assert saved.status_code == 200, saved.text
    assert saved.json()["data"]["service_types"] == ["vehicle_care"]

    hall = client.get("/api/v1/escort/orders/available", headers=supplier)
    ids = {item["task_id"] for item in hall.json()["data"]}
    assert care_task in ids
    assert escort_task not in ids
    assert agency_task not in ids

    # 只勾选陪驾
    client.put(
        "/api/v1/escort/coach/preferences",
        json={"service_types": ["escort"]},
        headers=supplier,
    )
    hall = client.get("/api/v1/escort/orders/available", headers=supplier)
    ids = {item["task_id"] for item in hall.json()["data"]}
    assert escort_task in ids
    assert care_task not in ids


def test_coach_preferences_reject_unknown_business(client_and_server):
    """勾选不存在的业务类型返回 422。"""
    client, server = client_and_server
    from umcp_core.transport.auth import _ClaimsUser

    server.user_repo.save(_ClaimsUser(user_id="coach_1", name="司机一"))
    resp = client.put(
        "/api/v1/escort/coach/preferences",
        json={"service_types": ["not_exists"]},
        headers=_headers("coach_1", roles=["supplier"]),
    )
    assert resp.status_code == 422
