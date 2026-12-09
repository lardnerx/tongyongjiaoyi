"""实时单抢单流程测试。"""
from __future__ import annotations

import threading

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client_and_server():
    """带陪驾插件的 FastAPI 应用。"""
    from umcp_core.core.domain import DomainTag
    from umcp_core.core.resource import Resource, ResourceStatus
    from umcp_core.layers.l1 import PhoneAuthProvider
    from umcp_core.layers.l3 import InstantMatch, MatchResult
    from umcp_core.server import UMCPServer
    from umcp_core.transport.app import create_app
    from umcp_core.transport.config import TransportConfig
    from umcp_core.transport.auth import JwtService, _ClaimsUser, _ClaimsDemander, _ClaimsSupplier

    server = UMCPServer()
    server.use_in_memory_repositories()
    server.set_auth_provider(PhoneAuthProvider())
    # 走完整插件加载：同时应用 plugin.json 的 access_rule_expression，
    # 保证抢单准入测试覆盖真实的 L7 规则注册路径。
    server.load_plugin("escort_driving")
    config = TransportConfig(jwt_secret="test-secret")
    app = create_app(server, config)
    client = TestClient(app)
    return client, server


def _auth_headers(server, user_id="u1", roles=None):
    """生成已认证请求头。"""
    from umcp_core.transport.auth import JwtService, _ClaimsUser, _ClaimsDemander, _ClaimsSupplier

    jwt = JwtService("test-secret")
    user = _ClaimsUser(user_id=user_id, name="Test")
    user.add_role(_ClaimsDemander())
    if roles and "supplier" in roles:
        user.add_role(_ClaimsSupplier())
    if roles:
        user.switch_role(roles[0])
    tokens = jwt.issue(user)
    return {"Authorization": f"Bearer {tokens['access_token']}"}


def _create_order(client, server, demander_id="u1"):
    """创建实时单并返回 task_id。"""
    resp = client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": demander_id,
            "domain_tag": "escort",
            "origin_lat": 39.9,
            "origin_lng": 116.4,
            "car_type": "manual",
            "required_skills": ["coach_license"],
            "duration_hours": 2,
            "order_type": "REALTIME",
        },
        headers=_auth_headers(server, demander_id),
    )
    return resp.json()["data"]["task_id"]


def test_create_realtime_order_returns_published(client_and_server):
    """实时单下单后状态为 published（抢单模式，不自动分配）。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    resp = client.get(
        f"/api/v1/escort/orders/{task_id}",
        headers=_auth_headers(server),
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["status"] == "published"
    assert data["order_type"] == "REALTIME"


def test_claim_order_success(client_and_server):
    """教练抢单成功，状态变为 assigned。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["status"] == "assigned"
    assert data["assigned_resource_id"] == "coach_1"


def test_claim_already_assigned_fails(client_and_server):
    """已被抢的订单无法再次抢单。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    resp2 = client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_2"},
        headers=_auth_headers(server, "coach_2", roles=["supplier"]),
    )
    # IllegalStateError → HTTP 409 Conflict（订单已被抢，与当前状态冲突）
    assert resp2.status_code == 409


def test_check_in_transitions_to_in_progress(client_and_server):
    """教练签到，状态变为 in_progress。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    assert resp.status_code == 200
    assert resp.json()["data"]["status"] == "in_progress"


def test_arrive_transitions_to_arrived(client_and_server):
    """司机点击已到达：状态变为 arrived，客户订单同步可见，随后仍可开始服务。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/arrive",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["status"] == "arrived"
    assert data["arrived_at"]

    # 客户侧订单详情同步显示「已到达」
    detail = client.get(
        f"/api/v1/escort/orders/{task_id}",
        headers=_auth_headers(server, "u1"),
    )
    assert detail.json()["data"]["status"] == "arrived"

    # 到达后仍可开始服务
    check_in = client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    assert check_in.json()["data"]["status"] == "in_progress"


def test_check_out_transitions_to_completed(client_and_server):
    """教练签退，状态变为 completed。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/check-out",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    assert resp.status_code == 200
    assert resp.json()["data"]["status"] == "completed"


# ---------- 越权校验测试 ----------


def test_claim_for_other_coach_fails(client_and_server):
    """越权抢单：coach_1 不能为 coach_2 抢单，返回 403。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_2"},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    assert resp.status_code == 403


def test_check_in_for_other_coach_fails(client_and_server):
    """越权签到：coach_2 不能为 coach_1 签到，返回 403。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_auth_headers(server, "coach_2", roles=["supplier"]),
    )
    assert resp.status_code == 403


def test_check_out_for_other_coach_fails(client_and_server):
    """越权签退：coach_2 不能为 coach_1 签退，返回 403。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": "coach_1"},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    client.post(
        f"/api/v1/escort/orders/{task_id}/check-in",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_auth_headers(server, "coach_1", roles=["supplier"]),
    )
    resp = client.post(
        f"/api/v1/escort/orders/{task_id}/check-out",
        json={"coach_id": "coach_1", "lat": 39.9, "lng": 116.4},
        headers=_auth_headers(server, "coach_2", roles=["supplier"]),
    )
    assert resp.status_code == 403


# ---------- 并发抢单测试 ----------


def test_concurrent_claim_only_one_succeeds(client_and_server):
    """并发抢单：两个教练同时抢同一订单，只有一个成功（200），另一个失败（409）。

    验证 per-task_id 锁能有效串行化抢单操作，避免竞态条件。
    """
    client, server = client_and_server
    task_id = _create_order(client, server)

    # 创建两个独立 TestClient 共享同一 app（各自有独立事件循环/portal）
    app = client.app
    client_a = TestClient(app)
    client_b = TestClient(app)

    results: list[tuple[str, int]] = []
    results_lock = threading.Lock()
    barrier = threading.Barrier(2)

    def claim(client_x: TestClient, coach_id: str) -> None:
        try:
            barrier.wait(timeout=5)
            resp = client_x.post(
                f"/api/v1/escort/orders/{task_id}/claim",
                json={"coach_id": coach_id},
                headers=_auth_headers(server, coach_id, roles=["supplier"]),
            )
            with results_lock:
                results.append((coach_id, resp.status_code))
        except Exception as e:
            with results_lock:
                results.append((coach_id, f"error: {e}"))

    t_a = threading.Thread(target=claim, args=(client_a, "coach_1"))
    t_b = threading.Thread(target=claim, args=(client_b, "coach_2"))
    t_a.start()
    t_b.start()
    t_a.join(timeout=10)
    t_b.join(timeout=10)

    status_codes = [r[1] for r in results]
    assert len(results) == 2, f"两个线程都应完成，实际: {results}"
    assert status_codes.count(200) == 1, (
        f"期望恰好一个抢单成功，实际: {results}"
    )
    assert status_codes.count(409) == 1, (
        f"期望恰好一个抢单失败（409），实际: {results}"
    )


# ---------- L7 抢单准入测试 ----------


def _register_coach(server, coach_id, *, certified=True, disabled=False):
    """注册 L2 教练资源（默认具备有效 coach_license）。"""
    from plugins.escort_driving.resources import CoachResource
    from umcp_core.core.domain import DomainTag
    from umcp_core.core.resource import Capability, ResourceStatus

    capabilities = [
        Capability(
            type="certification",
            name="coach_license",
            value="A1",
            verified=True,
        )
    ] if certified else []
    resource = CoachResource(
        supplier_id=coach_id,
        domain_tag=DomainTag.of("escort"),
        current_lat=39.9,
        current_lng=116.4,
        capabilities=capabilities,
    )
    if disabled:
        resource.status = ResourceStatus.DISABLED
    server.resource_repo.save(resource)
    return resource


def _record_rating(server, coach_id, score):
    """写入一条历史评价，使教练进入「已评级」状态。"""
    from umcp_core.layers.l5 import Evaluation

    engine = server.trust_engine_for("escort")
    engine.record_evaluation(
        Evaluation(
            evaluator_id="student_1",
            evaluatee_id=coach_id,
            task_id="history_task",
            ratings={
                "teaching_ability": score,
                "patience": score,
                "safety_record": score,
            },
        )
    )


def _claim(client, server, task_id, coach_id):
    return client.post(
        f"/api/v1/escort/orders/{task_id}/claim",
        json={"coach_id": coach_id},
        headers=_auth_headers(server, coach_id, roles=["supplier"]),
    )


def test_claim_rejected_when_coach_lacks_license(client_and_server):
    """教练资源登记了资质但缺 coach_license：403，订单保持 published。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    from plugins.escort_driving.resources import CoachResource
    from umcp_core.core.domain import DomainTag
    from umcp_core.core.resource import Capability, ResourceStatus

    resource = CoachResource(
        supplier_id="coach_1",
        domain_tag=DomainTag.of("escort"),
        current_lat=39.9,
        current_lng=116.4,
        capabilities=[
            Capability(
                type="certification",
                name="driver_license",
                value="C1",
                verified=True,
            )
        ],
    )
    resource.status = ResourceStatus.IDLE
    server.resource_repo.save(resource)

    resp = _claim(client, server, task_id, "coach_1")
    assert resp.status_code == 403
    assert server.task_repo.find_by_id(task_id).status == "published"
    assert server.deal_repo.find_by_task(task_id) == []


def test_claim_rejected_when_trust_score_below_floor(client_and_server):
    """已评级且信任分低于 4.0：403，订单与交易均不变化。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    _register_coach(server, "coach_1")
    _record_rating(server, "coach_1", 2.0)

    resp = _claim(client, server, task_id, "coach_1")
    assert resp.status_code == 403
    assert server.task_repo.find_by_id(task_id).status == "published"
    assert server.deal_repo.find_by_task(task_id) == []


def test_claim_rejected_when_resource_disabled(client_and_server):
    """教练资源被禁用：403。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    _register_coach(server, "coach_1", disabled=True)

    resp = _claim(client, server, task_id, "coach_1")
    assert resp.status_code == 403
    assert server.task_repo.find_by_id(task_id).status == "published"


def test_claim_allowed_for_licensed_coach_with_good_trust(client_and_server):
    """资质齐全且信任分达标：抢单成功。"""
    client, server = client_and_server
    task_id = _create_order(client, server)
    _register_coach(server, "coach_1")
    _record_rating(server, "coach_1", 5.0)

    resp = _claim(client, server, task_id, "coach_1")
    assert resp.status_code == 200
    assert resp.json()["data"]["status"] == "assigned"


# ---------- 服务品类准入测试 ----------


def _create_service_order(client, server, service_type="charge", quantity=10, demander_id="u1"):
    """创建服务单并返回 task_id。"""
    resp = client.post(
        "/api/v1/escort/orders",
        json={
            "demander_id": demander_id,
            "domain_tag": "escort",
            "origin_lat": 39.9,
            "origin_lng": 116.4,
            "car_type": "",
            "required_skills": [],
            "duration_hours": 1,
            "order_type": "REALTIME",
            "service_type": service_type,
            "service_quantity": quantity,
        },
        headers=_auth_headers(server, demander_id),
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]["task_id"]


def _register_resource_with_capabilities(server, supplier_id, names):
    """注册只具备指定 L2 资质的教练资源。"""
    from plugins.escort_driving.resources import CoachResource
    from umcp_core.core.domain import DomainTag
    from umcp_core.core.resource import Capability

    resource = CoachResource(
        supplier_id=supplier_id,
        domain_tag=DomainTag.of("escort"),
        current_lat=39.9,
        current_lng=116.4,
        capabilities=[
            Capability(type="certification", name=name, value="1", verified=True)
            for name in names
        ],
    )
    server.resource_repo.save(resource)
    return resource


def test_service_order_locks_required_credentials(client_and_server):
    """服务单把品类资质固化到订单对象上，历史单不依赖目录变更。"""
    client, server = client_and_server
    task_id = _create_service_order(client, server, service_type="tire", quantity=None)

    task = server.task_repo.find_by_id(task_id)
    assert task.structured_fields["required_credentials"] == ["roadside_assistance"]
    # 订单类别随订单下发：服务单为 service，陪驾单为 escort
    resp = client.get(
        f"/api/v1/escort/orders/{task_id}",
        headers=_auth_headers(server, "u1"),
    )
    assert resp.json()["data"]["order_kind"] == "service"


def test_escort_order_kind_is_escort(client_and_server):
    """陪驾单 order_kind 为 escort。"""
    client, server = client_and_server
    task_id = _create_order(client, server)

    resp = client.get(
        f"/api/v1/escort/orders/{task_id}",
        headers=_auth_headers(server, "u1"),
    )
    assert resp.json()["data"]["order_kind"] == "escort"


def test_claim_service_order_allowed_without_category_credential(client_and_server):
    """服务单不校验品类资质：只有教练资质的司机也能抢充电单。"""
    client, server = client_and_server
    task_id = _create_service_order(client, server, service_type="charge", quantity=10)
    _register_coach(server, "coach_1")

    resp = _claim(client, server, task_id, "coach_1")
    assert resp.status_code == 200
    assert resp.json()["data"]["status"] == "assigned"


def test_claim_service_order_allowed_with_category_credential(client_and_server):
    """具备道路救援资质（无教练资质）可抢补胎单。"""
    client, server = client_and_server
    task_id = _create_service_order(client, server, service_type="tire", quantity=None)
    _register_resource_with_capabilities(server, "coach_1", ["roadside_assistance"])

    resp = _claim(client, server, task_id, "coach_1")
    assert resp.status_code == 200
    assert resp.json()["data"]["status"] == "assigned"


def test_claim_service_order_rejected_when_trust_score_below_floor(client_and_server):
    """服务单仍需满足信任分门槛：2.0 分抢单 403。"""
    client, server = client_and_server
    task_id = _create_service_order(client, server, service_type="tire", quantity=None)
    _register_resource_with_capabilities(server, "coach_1", ["roadside_assistance"])
    _record_rating(server, "coach_1", 2.0)

    resp = _claim(client, server, task_id, "coach_1")
    assert resp.status_code == 403
    assert "信任分" in resp.json()["message"]
    assert server.task_repo.find_by_id(task_id).status == "published"
