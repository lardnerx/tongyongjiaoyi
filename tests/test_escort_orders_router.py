"""陪驾订单 router 测试。"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def app_with_escort():
    """带陪驾插件的 FastAPI 应用。"""
    from umcp_core.core.domain import DomainTag
    from umcp_core.core.resource import Resource, ResourceStatus
    from umcp_core.layers.l1 import PhoneAuthProvider
    from umcp_core.layers.l3 import InstantMatch, MatchResult
    from umcp_core.server import UMCPServer
    from umcp_core.transport.app import create_app
    from umcp_core.transport.config import TransportConfig
    from plugins.escort_driving import register_plugin

    class _Coach(Resource):
        def __init__(self, rid="coach_1"):
            super().__init__(
                supplier_id="supplier_1",
                domain_tag=DomainTag.of("escort"),
                resource_id=rid,
            )
            self.status = ResourceStatus.IDLE
            self.metadata["car_type"] = "AUTO"
            self.metadata["coach_level"] = "BRONZE"

        def resource_type(self) -> str:
            return "coach"

    class _RealtimeMatch(InstantMatch):
        def execute(self, task, candidates):
            return MatchResult(
                task_id=task.task_id,
                selected_resource_id="coach_1",
                candidates=[r.resource_id for r in candidates],
            )

    server = UMCPServer()
    # 先设置认证提供方再装配仓储，认证提供方才能拿到 user_repo 持久化注册用户
    server.set_auth_provider(PhoneAuthProvider())
    server.use_in_memory_repositories()
    register_plugin(server)
    # 覆盖实时单匹配策略：测试用 Coach 无 coach_license 资质，
    # 默认 InstantMatch + CredentialFilter 会过滤掉所有教练导致任务被取消。
    # 注册 _RealtimeMatch 让实时单能命中 coach_1，便于取消测试。
    server.register_match_strategy("escort", _RealtimeMatch())
    server.resource_repo.save(_Coach("coach_1"))
    server.resource_repo.save(_Coach("coach_2"))
    server.resource_repo.save(_Coach("coach_3"))
    config = TransportConfig(jwt_secret="test-secret")
    return create_app(server, config)


@pytest.fixture
def client(app_with_escort):
    return TestClient(app_with_escort)


@pytest.fixture
def authed_client(client, jwt_service):
    """预登录的 TestClient。"""
    from umcp_core.core.domain import Credential
    from umcp_core.layers.l1 import PhoneAuthProvider
    user = PhoneAuthProvider().authenticate(Credential("phone", "13800000000"))
    token = jwt_service.issue(user)["access_token"]
    client.headers.update({"Authorization": f"Bearer {token}"})
    return client


def test_create_realtime_order(authed_client):
    """学员创建实时单。"""
    resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "student_1",
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
            "title": "下班回家",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["code"] == 0
    assert data["data"]["order_type"] == "REALTIME"
    assert data["data"]["task_id"]


def test_create_scheduled_order_returns_candidates(authed_client):
    """学员创建预约单，返回 Top3 候选教练。"""
    resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "student_1",
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "SCHEDULED",
            "scheduled_at": "2026-08-15T10:00:00",
            "coach_level_pref": "BRONZE",
            "title": "周末练车",
        },
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["order_type"] == "SCHEDULED"
    assert data["task_id"]
    assert isinstance(data["candidates"], list)
    assert len(data["candidates"]) <= 3


def test_list_orders(authed_client):
    """查询学员订单列表。"""
    # 先创建一个订单
    authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "student_1",
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    resp = authed_client.get("/api/v1/escort/orders?demander_id=student_1")
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert isinstance(data, list)
    assert len(data) >= 1


def test_get_order_detail(authed_client):
    """查询单个订单详情。"""
    create_resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "student_1",
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    task_id = create_resp.json()["data"]["task_id"]
    resp = authed_client.get(f"/api/v1/escort/orders/{task_id}")
    assert resp.status_code == 200
    assert resp.json()["data"]["task_id"] == task_id
    # created_at 必须带时区，否则前端按本地时区解析会早 8 小时并误判「已超时」
    created_at = resp.json()["data"]["created_at"]
    assert created_at is not None
    assert created_at.endswith("+00:00") or created_at.endswith("Z")


def test_cancel_order(authed_client, jwt_service):
    """学员取消订单。"""
    # 权限校验要求 demander_id 与登录用户一致，从 JWT 解析 user_id
    token = authed_client.headers["Authorization"].replace("Bearer ", "")
    user_id = jwt_service.decode(token)["sub"]
    create_resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": user_id,
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    task_id = create_resp.json()["data"]["task_id"]
    resp = authed_client.post(f"/api/v1/escort/orders/{task_id}/cancel")
    assert resp.status_code == 200


def test_confirm_payment_after_completed(authed_client):
    """客户在已完成订单上确认完成并支付，记录确认时间与结算金额。"""
    uid = authed_client.get("/api/v1/auth/me").json()["data"]["user_id"]
    create_resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": uid,
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "economy",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    task_id = create_resp.json()["data"]["task_id"]

    # 未完成订单不允许确认支付
    early = authed_client.post(f"/api/v1/escort/orders/{task_id}/confirm")
    assert early.status_code >= 400

    authed_client.post(
        f"/api/v1/escort/orders/{task_id}/claim", json={"coach_id": uid}
    )
    authed_client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": uid, "lat": 39.9, "lng": 116.4},
    )
    authed_client.post(
        f"/api/v1/escort/orders/{task_id}/check-out",
        json={"coach_id": uid, "lat": 39.9, "lng": 116.4},
    )

    confirmed = authed_client.post(f"/api/v1/escort/orders/{task_id}/confirm")
    data = confirmed.json()["data"]
    assert data["customer_confirmed_at"]
    assert data["settled_amount"] == 200.0

    # 重复确认幂等
    again = authed_client.post(f"/api/v1/escort/orders/{task_id}/confirm")
    assert again.status_code == 200
    assert again.json()["data"]["customer_confirmed_at"] == data["customer_confirmed_at"]

    # 司机余额 = 已确认支付订单金额合计
    balance = authed_client.get("/api/v1/escort/orders/balance").json()["data"]
    assert balance["balance"] == 200.0
    assert balance["order_count"] == 1


def test_driver_can_confirm_payment(client, jwt_service):
    """后付费：订单完成后司机也可确认收款（客户扫码付款后由司机确认）。"""
    from umcp_core.transport.auth import _ClaimsUser, _ClaimsDemander, _ClaimsSupplier

    def _headers(uid: str, role: str) -> dict:
        user = _ClaimsUser(user_id=uid, name="Test")
        user.add_role(_ClaimsDemander())
        user.add_role(_ClaimsSupplier())
        user.switch_role(role)
        token = jwt_service.issue(user)["access_token"]
        return {"Authorization": f"Bearer {token}"}

    customer = "cust_confirm_by_driver"
    resp = client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": customer,
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "economy",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
        headers=_headers(customer, "demander"),
    )
    task_id = resp.json()["data"]["task_id"]

    # 司机抢单并完成服务
    claimed = client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_headers("coach_1", "supplier"),
    )
    assert claimed.status_code == 200, claimed.json()
    client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_headers("coach_1", "supplier"),
    )
    client.post(
        f"/api/v1/escort/orders/{task_id}/check-out",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_headers("coach_1", "supplier"),
    )

    # 无关用户不能确认
    denied = client.post(
        f"/api/v1/escort/orders/{task_id}/confirm",
        headers=_headers("someone_else", "demander"),
    )
    assert denied.status_code == 403

    confirmed = client.post(
        f"/api/v1/escort/orders/{task_id}/confirm",
        headers=_headers("coach_1", "supplier"),
    )
    assert confirmed.status_code == 200
    data = confirmed.json()["data"]
    assert data["customer_confirmed_at"]
    assert data["settled_amount"] == 200.0


def test_order_detail_returns_phone_after_claim(client):
    """抢单后订单详情返回双方电话（未抢单不返回），供双方拨号联系。"""
    phone = "13900000200"
    reg = client.post(
        "/api/v1/auth/register", json={"phone": phone, "name": "电话测试"}
    )
    assert reg.status_code == 200, reg.json()
    headers = {"Authorization": f"Bearer {reg.json()['data']['access_token']}"}
    uid = client.get("/api/v1/auth/me", headers=headers).json()["data"]["user_id"]

    create_resp = client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": uid,
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "economy",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
        headers=headers,
    )
    task_id = create_resp.json()["data"]["task_id"]

    # 未抢单：不返回任何一方号码
    before = client.get(
        f"/api/v1/escort/orders/{task_id}", headers=headers
    ).json()["data"]
    assert before["demander_phone"] is None
    assert before["assigned_resource_phone"] is None

    # 抢单后：双方订单可看到对方电话
    claimed = client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": uid},
        headers=headers,
    )
    assert claimed.status_code == 200, claimed.json()
    after = client.get(
        f"/api/v1/escort/orders/{task_id}", headers=headers
    ).json()["data"]
    assert after["demander_phone"] == phone
    assert after["assigned_resource_phone"] == phone


def test_realtime_order_creates_deal_with_pricing(authed_client, app_with_escort):
    """实时单抢单即建立 Deal，计价与佣金由 PaymentSchema 负责。"""
    server = app_with_escort.state.server
    uid = authed_client.get("/api/v1/auth/me").json()["data"]["user_id"]

    create_resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": uid,
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "economy",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    task_id = create_resp.json()["data"]["task_id"]

    claimed = authed_client.post(
        f"/api/v1/escort/orders/{task_id}/claim", json={"coach_id": uid}
    )
    deal_id = claimed.json()["data"]["deal_id"]
    assert deal_id

    deal = server.deal_repo.find_by_id(deal_id)
    assert deal.status == "active"
    assert deal.final_amount == 200.0  # economy 100 元/时 × 2 小时
    assert deal.metadata["commission"] == 40.0  # 20% 平台佣金
    assert deal.metadata["supplier_amount"] == 160.0
    assert deal.metadata["pricing"]["rate"] == 100.0
    assert deal.metadata["pricing"]["deposit_amount"] == 60.0

    authed_client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": uid, "lat": 39.9, "lng": 116.4},
    )
    assert server.deal_repo.find_by_id(deal_id).status == "in_service"

    authed_client.post(
        f"/api/v1/escort/orders/{task_id}/check-out",
        json={"coach_id": uid, "lat": 39.9, "lng": 116.4},
    )
    assert server.deal_repo.find_by_id(deal_id).status == "completed"

    confirmed = authed_client.post(f"/api/v1/escort/orders/{task_id}/confirm")
    data = confirmed.json()["data"]
    assert data["deal_id"] == deal_id
    assert data["settled_amount"] == 200.0

    settled_deal = server.deal_repo.find_by_id(deal_id)
    assert settled_deal.metadata["commission"] == 40.0
    assert settled_deal.metadata["supplier_amount"] == 160.0


def test_check_in_out_records_timestamps(authed_client):
    """签到/签退记录时间戳，供计时页与结算页使用。"""
    uid = authed_client.get("/api/v1/auth/me").json()["data"]["user_id"]
    create_resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "student_1",
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    task_id = create_resp.json()["data"]["task_id"]
    authed_client.post(
        f"/api/v1/escort/orders/{task_id}/claim", json={"coach_id": uid}
    )

    check_in = authed_client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": uid, "lat": 39.9, "lng": 116.4},
    ).json()["data"]
    assert check_in["status"] == "in_progress"
    assert check_in["check_in_at"]

    check_out = authed_client.post(
        f"/api/v1/escort/orders/{task_id}/check-out",
        json={"coach_id": uid, "lat": 39.9, "lng": 116.4},
    ).json()["data"]
    assert check_out["status"] == "completed"
    assert check_out["check_in_at"] == check_in["check_in_at"]
    assert check_out["check_out_at"]


def test_list_orders_by_coach_id(authed_client):
    """司机按 coach_id 能查到已接订单，其他司机查不到。"""
    uid = authed_client.get("/api/v1/auth/me").json()["data"]["user_id"]
    create_resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "student_1",
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    task_id = create_resp.json()["data"]["task_id"]
    claim_resp = authed_client.post(
        f"/api/v1/escort/orders/{task_id}/claim", json={"coach_id": uid}
    )
    assert claim_resp.status_code == 200

    mine = authed_client.get("/api/v1/escort/orders", params={"coach_id": uid})
    assert task_id in [o["task_id"] for o in mine.json()["data"]]

    other = authed_client.get(
        "/api/v1/escort/orders", params={"coach_id": "coach_x"}
    )
    assert task_id not in [o["task_id"] for o in other.json()["data"]]


def test_list_orders_sorted_by_created_at_desc(authed_client):
    """我的订单按下单时间倒序返回（新单在前）。"""
    payload = {
        "demander_id": "student_1",
        "domain_tag": "escort",
        "origin_lat": 39.9042,
        "origin_lng": 116.4074,
        "car_type": "AUTO",
        "required_skills": ["escort"],
        "duration_hours": 2,
        "order_type": "REALTIME",
    }
    first_id = authed_client.post("/api/v1/escort/orders", json=payload).json()["data"]["task_id"]
    second_id = authed_client.post("/api/v1/escort/orders", json=payload).json()["data"]["task_id"]

    resp = authed_client.get(
        "/api/v1/escort/orders", params={"demander_id": "student_1"}
    )
    assert resp.status_code == 200
    ids = [o["task_id"] for o in resp.json()["data"]]
    assert ids[:2] == [second_id, first_id]


def test_list_available_orders(authed_client):
    """司机接单大厅可拉取待抢的实时单（含起点坐标）。"""
    create_resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": "student_1",
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    task_id = create_resp.json()["data"]["task_id"]

    resp = authed_client.get("/api/v1/escort/orders/available")
    assert resp.status_code == 200
    items = resp.json()["data"]
    target = next(o for o in items if o["task_id"] == task_id)
    assert target["status"] == "published"
    assert target["origin_lat"] == 39.9042
    assert target["origin_lng"] == 116.4074


def test_cancel_order_rejected_after_service_started(authed_client):
    """服务已开始的订单不允许客户取消。"""
    uid = authed_client.get("/api/v1/auth/me").json()["data"]["user_id"]
    create_resp = authed_client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": uid,
            "domain_tag": "escort",
            "origin_lat": 39.9042,
            "origin_lng": 116.4074,
            "car_type": "AUTO",
            "required_skills": ["escort"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
    )
    task_id = create_resp.json()["data"]["task_id"]
    authed_client.post(f"/api/v1/escort/orders/{task_id}/claim", json={"coach_id": uid})
    authed_client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": uid, "lat": 39.9, "lng": 116.4},
    )

    resp = authed_client.post(f"/api/v1/escort/orders/{task_id}/cancel")
    assert resp.status_code >= 400
    detail = authed_client.get(f"/api/v1/escort/orders/{task_id}").json()["data"]
    assert detail["status"] == "in_progress"


def test_pick_coaches_for_order_filters_by_radius():
    """实时单首轮只推半径内在线教练；半径 <=0 时退化为全量在线教练。"""
    from types import SimpleNamespace

    from umcp_core.shared.lbs.in_memory import InMemoryLBSService
    from escort_driving.api.orders import _pick_coaches_for_order

    lbs = InMemoryLBSService()
    lbs.update_location("near", 39.9042, 116.4074)
    lbs.update_location("far", 31.2304, 121.4737)
    server = SimpleNamespace(
        ws_manager=SimpleNamespace(online_suppliers={"near", "far", "no_location"}),
        lbs_service=lbs,
    )

    # 5km 内只剩一个在线教练；无位置信息的教练不再收到首轮推送
    assert _pick_coaches_for_order(server, 39.9042, 116.4074, 5.0) == ["near"]

    # 半径为 0 表示不限距离
    assert set(_pick_coaches_for_order(server, 39.9042, 116.4074, 0)) == {
        "near",
        "far",
        "no_location",
    }

    # 未启用 LBS 时同样退化为全量
    server_no_lbs = SimpleNamespace(
        ws_manager=SimpleNamespace(online_suppliers={"near"}), lbs_service=None
    )
    assert _pick_coaches_for_order(server_no_lbs, 39.9, 116.4, 5.0) == ["near"]

    # 半径内没有在线教练时退化为全部在线教练（无位置信息的司机也能收到）
    server_no_nearby = SimpleNamespace(
        ws_manager=SimpleNamespace(online_suppliers={"no_location"}),
        lbs_service=lbs,
    )
    assert _pick_coaches_for_order(server_no_nearby, 39.9042, 116.4074, 1.0) == [
        "no_location"
    ]
