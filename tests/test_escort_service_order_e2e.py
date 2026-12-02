"""上门/应急服务单全链路测试：下单 → 抢单 → 签到 → 签退 → 确认支付。

覆盖点：
- 服务金额在下单时锁定，运营改价不影响存量订单；
- 抢单按品类资质准入（服务单要求 roadside_assistance 等）；
- Task 与 Deal 状态随签到/签退同步；
- 客户确认支付后金额、佣金、司机分成回写 Task 与 Deal；
- 重复确认幂等。
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client_and_server():
    """带陪驾插件的 FastAPI 应用（完整插件加载，含规则默认值与 Worker）。"""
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


def _auth_headers(server, user_id, *, role="demander"):
    """生成已认证请求头（教练用 supplier 角色）。"""
    from umcp_core.transport.auth import (
        JwtService,
        _ClaimsDemander,
        _ClaimsSupplier,
        _ClaimsUser,
    )

    jwt = JwtService("test-secret")
    user = _ClaimsUser(user_id=user_id, name=f"用户{user_id}")
    user.add_role(_ClaimsDemander())
    if role == "supplier":
        user.add_role(_ClaimsSupplier())
        user.switch_role("supplier")
    tokens = jwt.issue(user)
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _create_service_order(
    client,
    server,
    service_type="tire",
    quantity=None,
    demander_id="u1",
):
    """创建服务单，返回订单数据。"""
    resp = client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": demander_id,
            "domain_tag": "escort",
            "origin_lat": 39.9,
            "origin_lng": 116.4,
            "origin_address": "北京市朝阳区测试路 1 号",
            "car_type": "",
            "required_skills": [],
            "duration_hours": 1,
            "order_type": "REALTIME",
            "service_type": service_type,
            "service_quantity": quantity,
            "remark": "门口有台阶",
        },
        headers=_auth_headers(server, demander_id),
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]


def _register_coach(server, coach_id, credential):
    """注册仅具备指定品类资质的 L2 教练资源。"""
    from plugins.escort_driving.resources import CoachResource
    from umcp_core.core.domain import DomainTag
    from umcp_core.core.resource import Capability

    resource = CoachResource(
        supplier_id=coach_id,
        domain_tag=DomainTag.of("escort"),
        current_lat=39.9,
        current_lng=116.4,
        capabilities=[
            Capability(type="certification", name=credential, value="1", verified=True)
        ],
    )
    server.resource_repo.save(resource)
    return resource


def _advance_to_completed(client, server, task_id, coach_id):
    """教练抢单 → 签到 → 签退，返回签退响应数据。"""
    supplier_headers = _auth_headers(server, coach_id, role="supplier")

    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": coach_id},
        headers=supplier_headers,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["status"] == "assigned"

    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": coach_id, "lat": 39.9, "lng": 116.4},
        headers=supplier_headers,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["status"] == "in_progress"

    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/check-out",
        json={"coach_id": coach_id, "lat": 39.9, "lng": 116.4},
        headers=supplier_headers,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["status"] == "completed"
    return resp.json()["data"]


def test_service_order_full_chain_settles_locked_amount(client_and_server):
    """补胎单全链路：下单锁定 50 元，中途改价仍按 50 元结算。"""
    client, server = client_and_server
    order = _create_service_order(client, server, service_type="tire")
    task_id = order["task_id"]

    # 下单结果：类别、金额、状态、服务信息
    assert order["order_kind"] == "service"
    assert order["service_name"] == "补胎"
    assert order["service_amount"] == 50.0
    assert order["status"] == "published"

    # 大厅可见服务单（含服务字段与锁定金额）
    hall = client.get(
        "/api/v1/escort/orders/available",
        headers=_auth_headers(server, "coach_1", role="supplier"),
    )
    assert hall.status_code == 200
    listed = [o for o in hall.json()["data"] if o["task_id"] == task_id]
    assert len(listed) == 1
    assert listed[0]["service_type"] == "tire"
    assert listed[0]["service_amount"] == 50.0

    _register_coach(server, "coach_1", "roadside_assistance")

    # 下单后运营改价：结算仍用下单锁定价
    server.rule_config.set(
        key="escort.pricing.service_unit_prices",
        value={"tire": 80.0},
        updated_by="admin",
        category="escort.pricing",
    )

    completed = _advance_to_completed(client, server, task_id, "coach_1")
    assert completed["check_in_at"] is not None
    assert completed["check_out_at"] is not None
    assert completed["assigned_resource_id"] == "coach_1"

    # 交易状态跟随到 completed
    deal = server.deal_repo.find_by_task(task_id)[-1]
    assert deal.status == "completed"

    # 客户确认支付：按锁定价 50 元结算
    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/confirm",
        headers=_auth_headers(server, "u1"),
    )
    assert resp.status_code == 200, resp.text
    settled = resp.json()["data"]
    assert settled["settled_amount"] == 50.0
    assert settled["customer_confirmed_at"] is not None

    # 佣金 20%、司机分成 80% 回写 Deal
    deal = server.deal_repo.find_by_task(task_id)[-1]
    assert deal.final_amount == 50.0
    assert deal.metadata["commission"] == 10.0
    assert deal.metadata["supplier_amount"] == 40.0
    assert deal.metadata["pricing"]["locked_amount"] == 50.0

    # 重复确认幂等：金额不变
    resp2 = client.post(
        f"/api/v1/escort/orders/{task_id}/confirm",
        headers=_auth_headers(server, "u1"),
    )
    assert resp2.status_code == 200
    assert resp2.json()["data"]["settled_amount"] == 50.0


@pytest.mark.parametrize(
    "service_type,quantity,expected_amount",
    [
        ("charge", 30, 90.0),  # 3 元/10 分钟 × 30 分钟
        ("housekeeping", 2, 100.0),  # 50 元/小时 × 2 小时
        ("repair", None, 80.0),  # 80 元/次
        ("vehicle_care", None, 120.0),  # 120 元/次
        ("vehicle_agency", None, 100.0),  # 100 元/次
    ],
)
def test_service_order_amounts_by_quantity_mode(
    client_and_server, service_type, quantity, expected_amount
):
    """按计费模式（分钟/小时/次）锁定的服务金额正确。"""
    client, server = client_and_server
    order = _create_service_order(
        client, server, service_type=service_type, quantity=quantity
    )
    assert order["service_amount"] == expected_amount

    # 完成履约并确认，结算金额与锁定价一致
    credential = {
        "charge": "roadside_assistance",
        "housekeeping": "housekeeping",
        "repair": "maintenance",
        "vehicle_care": "vehicle_care",
        "vehicle_agency": "vehicle_agency",
    }[service_type]
    _register_coach(server, "coach_1", credential)
    _advance_to_completed(client, server, order["task_id"], "coach_1")

    resp = client.post(
        f"/api/v1/escort/orders/{order['task_id']}/confirm",
        headers=_auth_headers(server, "u1"),
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["settled_amount"] == expected_amount


def test_service_order_claim_requires_category_credential(client_and_server):
    """只有教练资质的司机抢补胎单：403，订单保持 published，不建立交易。"""
    client, server = client_and_server
    order = _create_service_order(client, server, service_type="tire")
    task_id = order["task_id"]
    _register_coach(server, "coach_1", "coach_license")

    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", role="supplier"),
    )
    assert resp.status_code == 403
    assert "道路救援" in resp.json()["message"]
    assert server.task_repo.find_by_id(task_id).status == "published"
    assert server.deal_repo.find_by_task(task_id) == []


def test_service_order_cancel_after_claim_cancels_deal_and_charges_penalty(client_and_server):
    """服务单司机接单后取消：订单取消、交易取消，按类别扣 1 分信用分。"""
    client, server = client_and_server
    order = _create_service_order(client, server, service_type="tire")
    task_id = order["task_id"]
    _register_coach(server, "coach_1", "roadside_assistance")

    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", role="supplier"),
    )
    assert resp.status_code == 200

    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/cancel",
        headers=_auth_headers(server, "u1"),
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["status"] == "cancelled"
    assert data["cancel_penalty"] == 1.0

    deal = server.deal_repo.find_by_task(task_id)[-1]
    assert deal.status == "cancelled"
