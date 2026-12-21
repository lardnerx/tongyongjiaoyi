"""L2: PostgreSQL 仓储 CRUD 测试。

需要 PostgreSQL 服务。通过 TEST_DATABASE_URL 环境变量配置连接。
默认连接 docker-compose 提供的 umcp_dev 数据库。
"""

from __future__ import annotations

import os
import pytest
from datetime import datetime

from umcp_core.core.domain import DomainTag
from umcp_core.core.task import StandardTask, TaskStatus, CustomTask

pytestmark = pytest.mark.postgres


@pytest.fixture
def task_repo(pg_bundle):
    return pg_bundle.task_repo


class TestPostgresTaskRepository:
    def test_save_and_find_by_id(self, task_repo):
        task = StandardTask(
            demander_id="user-1",
            domain_tag=DomainTag.of("ride_hailing"),
            title="打车",
        )
        task_id = task.task_id
        task_repo.save(task)

        found = task_repo.find_by_id(task_id)
        assert found is not None
        assert found.task_id == task_id
        assert found.demander_id == "user-1"
        assert found.status == TaskStatus.DRAFT
        assert found.title == "打车"

    def test_find_by_id_nonexistent_returns_none(self, task_repo):
        assert task_repo.find_by_id("nonexistent-id") is None

    def test_save_upsert(self, task_repo):
        """同一 task_id 二次 save 应更新而非插入。"""
        task = StandardTask(
            demander_id="user-1",
            domain_tag=DomainTag.of("ride_hailing"),
            title="原标题",
        )
        task_repo.save(task)

        task.title = "新标题"
        task.status = TaskStatus.MATCHING
        task_repo.save(task)

        found = task_repo.find_by_id(task.task_id)
        assert found.title == "新标题"
        assert found.status == TaskStatus.MATCHING

    def test_find_by_demander(self, task_repo):
        t1 = StandardTask(demander_id="user-A", domain_tag=DomainTag.of("ride_hailing"))
        t2 = CustomTask(demander_id="user-A", domain_tag=DomainTag.of("group_buying"))
        t3 = StandardTask(demander_id="user-B", domain_tag=DomainTag.of("ride_hailing"))
        for t in [t1, t2, t3]:
            task_repo.save(t)

        results = task_repo.find_by_demander("user-A")
        assert len(results) == 2
        assert all(t.demander_id == "user-A" for t in results)

    def test_find_by_status_without_domain(self, task_repo):
        t1 = StandardTask(demander_id="u1", domain_tag=DomainTag.of("ride_hailing"))
        t2 = StandardTask(demander_id="u2", domain_tag=DomainTag.of("group_buying"))
        for t in [t1, t2]:
            task_repo.save(t)

        results = task_repo.find_by_status(TaskStatus.DRAFT)
        assert len(results) >= 2

    def test_find_by_status_with_domain_filter(self, task_repo):
        t1 = StandardTask(demander_id="u1", domain_tag=DomainTag.of("ride_hailing"))
        t2 = StandardTask(demander_id="u2", domain_tag=DomainTag.of("group_buying"))
        for t in [t1, t2]:
            task_repo.save(t)

        results = task_repo.find_by_status(
            TaskStatus.DRAFT, DomainTag.of("ride_hailing")
        )
        assert len(results) == 1
        assert results[0].domain_tag.value == "ride_hailing"

    def test_update_status(self, task_repo):
        task = StandardTask(demander_id="u1", domain_tag=DomainTag.of("ride_hailing"))
        task_repo.save(task)

        task_repo.update_status(task.task_id, TaskStatus.MATCHING)

        found = task_repo.find_by_id(task.task_id)
        assert found.status == TaskStatus.MATCHING

    def test_update_status_nonexistent_raises(self, task_repo):
        with pytest.raises(KeyError):
            task_repo.update_status("nonexistent", "completed")


from umcp_core.core.resource import Resource, ResourceStatus, Capability


class _TestResource(Resource):
    """测试用 Resource 子类。"""

    def resource_type(self) -> str:
        return "test_resource"


@pytest.fixture
def resource_repo(pg_bundle):
    return pg_bundle.resource_repo


class TestPostgresResourceRepository:
    def test_save_and_find_by_id(self, resource_repo):
        cap = Capability(type="certification", name="business_license", verified=True)
        res = _TestResource(
            supplier_id="sup-1",
            domain_tag=DomainTag.of("ride_hailing"),
            capabilities=[cap],
            metadata={"location": "北京"},
        )
        resource_repo.save(res)

        found = resource_repo.find_by_id(res.resource_id)
        assert found is not None
        assert found.supplier_id == "sup-1"
        assert found.domain_tag.value == "ride_hailing"
        assert len(found.capabilities) == 1
        assert found.capabilities[0].name == "business_license"
        assert found.capabilities[0].verified is True
        assert found.metadata == {"location": "北京"}

    def test_find_by_id_nonexistent(self, resource_repo):
        assert resource_repo.find_by_id("nonexistent") is None

    def test_find_by_supplier(self, resource_repo):
        r1 = _TestResource(supplier_id="sup-A", domain_tag=DomainTag.of("ride_hailing"))
        r2 = _TestResource(supplier_id="sup-B", domain_tag=DomainTag.of("ride_hailing"))
        for r in [r1, r2]:
            resource_repo.save(r)

        results = resource_repo.find_by_supplier("sup-A")
        assert len(results) == 1
        assert results[0].supplier_id == "sup-A"

    def test_find_available_by_domain(self, resource_repo):
        r1 = _TestResource(supplier_id="sup-1", domain_tag=DomainTag.of("ride_hailing"))
        r1.status = ResourceStatus.IDLE
        r2 = _TestResource(supplier_id="sup-2", domain_tag=DomainTag.of("group_buying"))
        r2.status = ResourceStatus.IDLE
        for r in [r1, r2]:
            resource_repo.save(r)

        results = resource_repo.find_available(DomainTag.of("ride_hailing"))
        assert len(results) == 1
        assert results[0].domain_tag.value == "ride_hailing"

    def test_update_status(self, resource_repo):
        res = _TestResource(supplier_id="sup-1", domain_tag=DomainTag.of("ride_hailing"))
        resource_repo.save(res)

        resource_repo.update_status(res.resource_id, ResourceStatus.BUSY)

        found = resource_repo.find_by_id(res.resource_id)
        assert found.status == ResourceStatus.BUSY

    def test_update_status_nonexistent_raises(self, resource_repo):
        with pytest.raises(KeyError):
            resource_repo.update_status("nonexistent", "idle")


from umcp_core.core.deal import Deal, DealStatus
from umcp_core.core.base import User, Demander, PermissionSet, Supplier


class _TestUser(User):
    """测试用 User 子类。"""

    def __init__(self, user_id, name, metadata=None):
        super().__init__(user_id=user_id, name=name, metadata=metadata)

    def authenticate(self, credential) -> bool:
        return True


class _TestDemander(Demander):
    @property
    def permissions(self) -> PermissionSet:
        return PermissionSet({"create_task"})


@pytest.fixture
def deal_repo(pg_bundle):
    return pg_bundle.deal_repo


@pytest.fixture
def user_repo(pg_bundle):
    return pg_bundle.user_repo


class TestPostgresDealRepository:
    def test_save_and_find_by_id(self, deal_repo):
        deal = Deal(
            task_id="task-1",
            resource_id="res-1",
            demander_id="user-1",
            supplier_id="sup-1",
            final_amount=88.88,
        )
        deal_repo.save(deal)

        found = deal_repo.find_by_id(deal.deal_id)
        assert found is not None
        assert found.task_id == "task-1"
        assert found.final_amount == 88.88
        assert found.status == DealStatus.PENDING

    def test_find_by_task(self, deal_repo):
        d1 = Deal(task_id="task-A", resource_id="r1", demander_id="u1", supplier_id="s1")
        d2 = Deal(task_id="task-A", resource_id="r2", demander_id="u1", supplier_id="s2")
        d3 = Deal(task_id="task-B", resource_id="r3", demander_id="u2", supplier_id="s3")
        for d in [d1, d2, d3]:
            deal_repo.save(d)

        results = deal_repo.find_by_task("task-A")
        assert len(results) == 2

    def test_find_by_supplier(self, deal_repo):
        d1 = Deal(task_id="t1", resource_id="r1", demander_id="u1", supplier_id="sup-A")
        d2 = Deal(task_id="t2", resource_id="r2", demander_id="u2", supplier_id="sup-B")
        for d in [d1, d2]:
            deal_repo.save(d)

        results = deal_repo.find_by_supplier("sup-A")
        assert len(results) == 1


class TestPostgresUserRepository:
    def test_save_and_find_by_id(self, user_repo):
        user = _TestUser(user_id="u-1", name="张三")
        user.add_role(_TestDemander())
        user_repo.save(user)

        found = user_repo.find_by_id("u-1")
        assert found is not None
        assert found.name == "张三"
        assert "demander" in found.roles

    def test_find_by_name(self, user_repo):
        user = _TestUser(user_id="u-1", name="李四")
        user_repo.save(user)

        found = user_repo.find_by_name("李四")
        assert found is not None
        assert found.user_id == "u-1"

    def test_find_by_id_nonexistent(self, user_repo):
        assert user_repo.find_by_id("nonexistent") is None


from umcp_core.layers.l5 import TrustProfile, Evaluation


@pytest.fixture
def trust_repo(pg_bundle):
    return pg_bundle.trust_repo


class TestPostgresTrustRepository:
    def test_save_and_find_by_domain(self, trust_repo):
        profile = TrustProfile(
            user_id="user-1",
            dimension_scores={"delivery": 0.9, "quality": 0.8},
            overall_score=0.85,
            domain_tag="ride_hailing",
        )
        trust_repo.save_profile(profile)

        found = trust_repo.find_profile_by_domain("user-1", "ride_hailing")
        assert found is not None
        assert found.user_id == "user-1"
        assert found.domain_tag == "ride_hailing"
        assert found.overall_score == 0.85
        assert found.dimension_scores == {"delivery": 0.9, "quality": 0.8}

    def test_domain_isolation(self, trust_repo):
        """同一用户不同 domain 的信任档案应隔离存储。"""
        profile_ride = TrustProfile(
            user_id="user-1",
            overall_score=0.85,
            domain_tag="ride_hailing",
        )
        profile_buy = TrustProfile(
            user_id="user-1",
            overall_score=0.60,
            domain_tag="group_buying",
        )
        trust_repo.save_profile(profile_ride)
        trust_repo.save_profile(profile_buy)

        found_ride = trust_repo.find_profile_by_domain("user-1", "ride_hailing")
        found_buy = trust_repo.find_profile_by_domain("user-1", "group_buying")
        assert found_ride.overall_score == 0.85
        assert found_buy.overall_score == 0.60

    def test_find_by_domain_nonexistent(self, trust_repo):
        assert trust_repo.find_profile_by_domain("nobody", "ride_hailing") is None

    def test_find_profile_returns_any(self, trust_repo):
        """find_profile 向后兼容：返回任意 domain 的 profile。"""
        profile = TrustProfile(
            user_id="user-1",
            overall_score=0.7,
            domain_tag="ride_hailing",
        )
        trust_repo.save_profile(profile)

        found = trust_repo.find_profile("user-1")
        assert found is not None
        assert found.user_id == "user-1"

    def test_save_and_find_evaluations(self, trust_repo):
        eval1 = Evaluation(
            evaluator_id="u1",
            evaluatee_id="u2",
            task_id="t1",
            ratings={"quality": 0.9},
            domain_tag="ride_hailing",
        )
        trust_repo.save_evaluation(eval1)

        results = trust_repo.find_evaluations("u2")
        assert len(results) == 1
        assert results[0].ratings == {"quality": 0.9}
        assert results[0].domain_tag == "ride_hailing"

    def test_find_evaluations_empty(self, trust_repo):
        assert trust_repo.find_evaluations("nobody") == []


from umcp_core.events.bus import Event
from umcp_core.events.types import EventType


@pytest.fixture
def event_repo(pg_bundle):
    return pg_bundle.event_repo


class TestPostgresEventRepository:
    def test_append_and_replay_all(self, event_repo):
        e1 = Event(
            type=EventType.TASK_PUBLISHED,
            source_layer="L2",
            payload={"task_id": "task-1"},
        )
        e2 = Event(
            type=EventType.TASK_COMPLETED,
            source_layer="L2",
            payload={"task_id": "task-1"},
        )
        event_repo.append(e1)
        event_repo.append(e2)

        events = event_repo.replay()
        assert len(events) >= 2
        types = [e.type for e in events[-2:]]
        assert EventType.TASK_PUBLISHED in types
        assert EventType.TASK_COMPLETED in types

    def test_replay_by_aggregate_id(self, event_repo):
        e1 = Event(
            type=EventType.TASK_PUBLISHED,
            source_layer="L2",
            payload={"task_id": "task-A"},
        )
        e2 = Event(
            type=EventType.TASK_PUBLISHED,
            source_layer="L2",
            payload={"task_id": "task-B"},
        )
        event_repo.append(e1)
        event_repo.append(e2)

        events = event_repo.replay("task-A")
        assert len(events) == 1
        assert events[0].payload["task_id"] == "task-A"

    def test_replay_empty(self, event_repo):
        events = event_repo.replay()
        assert events == []

    def test_replay_preserves_payload(self, event_repo):
        e = Event(
            type=EventType.TASK_ASSIGNED,
            source_layer="L2",
            payload={"task_id": "t1", "resource_id": "r1", "extra": "data"},
        )
        event_repo.append(e)

        events = event_repo.replay("t1")
        assert len(events) == 1
        assert events[0].payload["resource_id"] == "r1"
        assert events[0].payload["extra"] == "data"


class TestPostgresRepositoryBundle:
    def test_bundle_provides_all_repos(self, pg_bundle):
        """Bundle 应提供 6 个仓储 + event_repo。"""
        assert pg_bundle.task_repo is not None
        assert pg_bundle.resource_repo is not None
        assert pg_bundle.deal_repo is not None
        assert pg_bundle.user_repo is not None
        assert pg_bundle.trust_repo is not None
        assert pg_bundle.event_repo is not None

    def test_bundle_transaction_context(self, pg_bundle):
        """transaction() 上下文应支持跨仓储原子操作。"""
        from umcp_core.repositories.postgres.converters import task_to_orm

        task = StandardTask(
            demander_id="user-tx",
            domain_tag=DomainTag.of("ride_hailing"),
        )
        with pg_bundle.transaction() as session:
            session.merge(task_to_orm(task))

        found = pg_bundle.task_repo.find_by_id(task.task_id)
        assert found is not None
        assert found.demander_id == "user-tx"

    def test_bundle_transaction_rollback(self, pg_bundle):
        """transaction() 抛异常时应回滚。"""
        from umcp_core.repositories.postgres.converters import task_to_orm

        task = StandardTask(
            demander_id="user-rollback",
            domain_tag=DomainTag.of("ride_hailing"),
        )
        with pytest.raises(ValueError):
            with pg_bundle.transaction() as session:
                session.merge(task_to_orm(task))
                raise ValueError("模拟失败")

        found = pg_bundle.task_repo.find_by_id(task.task_id)
        assert found is None


class TestUMCPServerPostgresIntegration:
    def test_use_postgres_repositories(self, pg_bundle):
        """server.use_postgres_repositories 应注入所有仓储。"""
        from umcp_core.server import UMCPServer

        server = UMCPServer()
        # 直接注入预构建的 bundle（避免重复创建 engine）
        server.task_repo = pg_bundle.task_repo
        server.resource_repo = pg_bundle.resource_repo
        server.deal_repo = pg_bundle.deal_repo
        server.user_repo = pg_bundle.user_repo
        server.trust_repo = pg_bundle.trust_repo
        server.event_repo = pg_bundle.event_repo
        server._postgres_bundle = pg_bundle
        server.event_bus.subscribe_all(server.event_repo.append)

        # 验证仓储可用
        task = StandardTask(
            demander_id="server-test",
            domain_tag=DomainTag.of("ride_hailing"),
        )
        server.task_repo.save(task)
        found = server.task_repo.find_by_id(task.task_id)
        assert found is not None
        assert found.demander_id == "server-test"

    def test_dispose(self, pg_bundle):
        """dispose 应释放连接池。"""
        from umcp_core.server import UMCPServer

        server = UMCPServer()
        server._postgres_bundle = pg_bundle
        server.dispose()
        assert not hasattr(server, "_postgres_bundle")


class TestPostgresListAll:
    def test_task_list_all(self, pg_bundle):
        from umcp_core.core.task import StandardTask
        t1 = StandardTask(demander_id="u1", domain_tag=DomainTag.of("ride"))
        t2 = StandardTask(demander_id="u2", domain_tag=DomainTag.of("design"))
        pg_bundle.task_repo.save(t1)
        pg_bundle.task_repo.save(t2)
        result = pg_bundle.task_repo.list_all()
        task_ids = {t.task_id for t in result}
        assert t1.task_id in task_ids
        assert t2.task_id in task_ids

    def test_task_list_all_empty(self, pg_bundle):
        result = pg_bundle.task_repo.list_all()
        assert result == []

    def test_resource_list_all(self, pg_bundle):
        from umcp_core.core.resource import Resource
        class _R(Resource):
            def resource_type(self) -> str:
                return "test"
        r1 = _R(supplier_id="s1", domain_tag=DomainTag.of("ride"))
        r2 = _R(supplier_id="s2", domain_tag=DomainTag.of("design"))
        pg_bundle.resource_repo.save(r1)
        pg_bundle.resource_repo.save(r2)
        result = pg_bundle.resource_repo.list_all()
        resource_ids = {r.resource_id for r in result}
        assert r1.resource_id in resource_ids
        assert r2.resource_id in resource_ids

    def test_deal_list_all(self, pg_bundle):
        from umcp_core.core.deal import Deal
        d1 = Deal(task_id="t1", resource_id="r1", demander_id="u1", supplier_id="s1")
        d2 = Deal(task_id="t2", resource_id="r2", demander_id="u2", supplier_id="s2")
        pg_bundle.deal_repo.save(d1)
        pg_bundle.deal_repo.save(d2)
        result = pg_bundle.deal_repo.list_all()
        deal_ids = {d.deal_id for d in result}
        assert d1.deal_id in deal_ids
        assert d2.deal_id in deal_ids


class TestPostgresPaymentRepository:
    """支付单持久化测试。"""

    def _save(self, repo, payment_id="pay-1", deal_id="deal-1"):
        from umcp_core.shared.payment.base import PaymentStatusEnum, PaymentType

        repo.save(
            payment_id=payment_id,
            deal_id=deal_id,
            user_id="user-1",
            amount=100.0,
            payment_type=PaymentType.DEPOSIT,
            status=PaymentStatusEnum.PENDING,
            gateway="MockGateway",
            metadata={"source": "test"},
        )

    def test_bundle_provides_payment_repo(self, pg_bundle):
        from umcp_core.shared.payment.repository import PostgresPaymentRepository

        assert isinstance(pg_bundle.payment_repo, PostgresPaymentRepository)

    def test_save_and_find_by_id(self, pg_bundle):
        repo = pg_bundle.payment_repo
        self._save(repo)

        found = repo.find_by_id("pay-1")
        assert found is not None
        assert found["deal_id"] == "deal-1"
        assert found["user_id"] == "user-1"
        assert found["amount"] == 100.0
        assert found["type"] == "deposit"
        assert found["status"] == "pending"
        assert found["metadata"] == {"source": "test"}

    def test_find_by_deal_and_status(self, pg_bundle):
        from umcp_core.shared.payment.base import PaymentStatusEnum

        repo = pg_bundle.payment_repo
        self._save(repo, "pay-1", "deal-1")
        self._save(repo, "pay-2", "deal-1")

        assert len(repo.find_by_deal("deal-1")) == 2
        assert len(repo.find_by_status(PaymentStatusEnum.PENDING)) == 2
        assert repo.find_by_status(PaymentStatusEnum.PAID) == []

    def test_update_status_paid(self, pg_bundle):
        from umcp_core.shared.payment.base import PaymentStatusEnum

        repo = pg_bundle.payment_repo
        self._save(repo)
        paid_at = datetime(2026, 11, 17, 10, 0, 0)
        repo.update_status(
            "pay-1", PaymentStatusEnum.PAID, trade_no="wx-123", paid_at=paid_at
        )

        found = repo.find_by_id("pay-1")
        assert found["status"] == "paid"
        assert found["trade_no"] == "wx-123"
        assert found["paid_at"] == paid_at

    def test_refund_sets_status_and_refunded_at(self, pg_bundle):
        from umcp_core.shared.payment.base import PaymentStatusEnum

        repo = pg_bundle.payment_repo
        self._save(repo)
        repo.update_status("pay-1", PaymentStatusEnum.REFUNDED)

        found = repo.find_by_id("pay-1")
        assert found["status"] == "refunded"
        assert found["refunded_at"] is not None

    def test_record_survives_new_repository_instance(self, pg_bundle):
        """模拟重启：新仓储实例仍可读到已落库的支付单。"""
        from umcp_core.shared.payment.repository import PostgresPaymentRepository

        self._save(pg_bundle.payment_repo)

        new_repo = PostgresPaymentRepository(pg_bundle.SessionFactory)
        found = new_repo.find_by_id("pay-1")
        assert found is not None
        assert found["deal_id"] == "deal-1"


class TestPostgresRuleRepository:
    """规则配置持久化测试。"""

    def test_bundle_provides_rule_repo(self, pg_bundle):
        from umcp_core.shared.rules.repository import PostgresRuleRepository

        assert isinstance(pg_bundle.rule_repo, PostgresRuleRepository)

    def test_upsert_and_find_by_key(self, pg_bundle):
        repo = pg_bundle.rule_repo
        repo.upsert(
            "payment.timeout_seconds",
            1800,
            updated_by="admin",
            category="payment",
            description="支付超时时间",
        )

        found = repo.find_by_key("payment.timeout_seconds")
        assert found is not None
        assert found["rule_value"] == 1800
        assert found["version"] == 1
        assert found["category"] == "payment"

    def test_upsert_supports_list_value(self, pg_bundle):
        """阶梯罚金是列表类型，需无损存取。"""
        repo = pg_bundle.rule_repo
        tiers = [
            {"hours_before": 24, "penalty": 0.2},
            {"hours_before": 4, "penalty": 0.5},
        ]
        repo.upsert("escort.cancel.scheduled.penalty_tiers", tiers, "admin", "cancel")

        assert repo.find_by_key("escort.cancel.scheduled.penalty_tiers")["rule_value"] == tiers

    def test_upsert_increments_version_and_records_history(self, pg_bundle):
        repo = pg_bundle.rule_repo
        repo.upsert("payment.timeout_seconds", 1800, "admin", "payment")
        repo.upsert("payment.timeout_seconds", 900, "admin", "payment", reason="缩短超时")

        found = repo.find_by_key("payment.timeout_seconds")
        assert found["version"] == 2
        assert found["rule_value"] == 900

        history = repo.history("payment.timeout_seconds")
        assert len(history) == 2
        assert history[0]["old_value"] is None
        assert history[1]["old_value"] == 1800
        assert history[1]["new_value"] == 900
        assert history[1]["change_reason"] == "缩短超时"

    def test_list_by_category(self, pg_bundle):
        repo = pg_bundle.rule_repo
        repo.upsert("payment.timeout_seconds", 1800, "admin", "payment")
        repo.upsert("escort.cancel.realtime.timeout_seconds", 60, "admin", "cancel")

        assert len(repo.list_by_category("payment")) == 1
        assert len(repo.list_all()) == 2

    def test_record_survives_new_repository_instance(self, pg_bundle):
        """模拟重启：新仓储实例仍可读到已落库的规则。"""
        from umcp_core.shared.rules.repository import PostgresRuleRepository

        pg_bundle.rule_repo.upsert("payment.timeout_seconds", 1800, "admin", "payment")

        new_repo = PostgresRuleRepository(pg_bundle.SessionFactory)
        found = new_repo.find_by_key("payment.timeout_seconds")
        assert found is not None
        assert found["rule_value"] == 1800

class TestPostgresNotificationRepository:
    def test_save_list_and_mark_read(self, pg_bundle):
        """站内消息应落库、按用户隔离、可标记已读。"""
        from umcp_core.shared.notification.base import Notification

        repo = pg_bundle.notification_repo
        first_id = repo.save(
            Notification(user_id="u1", event_type="DEAL_CREATED", title="t1", body="b1")
        )
        repo.save(
            Notification(user_id="u1", event_type="DEAL_PAID", title="t2", body="b2")
        )
        repo.save(Notification(user_id="u2", event_type="DEAL_CREATED", title="t3", body="b3"))

        rows = repo.list_by_user("u1")
        assert [r["title"] for r in rows] == ["t2", "t1"]
        assert repo.count_unread("u1") == 2
        assert repo.list_by_user("u2")[0]["title"] == "t3"

        assert repo.mark_read("u1", first_id) is True
        assert repo.mark_read("u2", first_id) is False
        assert repo.count_unread("u1") == 1
        assert repo.mark_all_read("u1") == 1
        assert repo.count_unread("u1") == 0
        assert repo.list_by_user("u1", unread_only=True) == []

    def test_message_survives_new_repository_instance(self, pg_bundle):
        """模拟重启：新仓储实例仍可读到历史消息。"""
        from umcp_core.shared.notification.base import Notification
        from umcp_core.shared.notification.repository import PostgresNotificationRepository

        pg_bundle.notification_repo.save(
            Notification(user_id="u1", event_type="DEAL_CREATED", title="重启前", body="b")
        )

        new_repo = PostgresNotificationRepository(pg_bundle.SessionFactory)
        rows = new_repo.list_by_user("u1")
        assert len(rows) == 1
        assert rows[0]["title"] == "重启前"


class TestPostgresReviewRepository:
    """评价仓储：落库、按订单查询、唯一约束。"""

    def test_save_and_find_by_task(self, pg_bundle):
        repo = pg_bundle.review_repo
        repo.save(
            {
                "review_id": "rev_1",
                "task_id": "task_1",
                "reviewer_id": "u1",
                "reviewer_role": "STUDENT",
                "evaluatee_id": "coach_1",
                "ratings": {"overall": 5},
                "comment": "好评",
            }
        )
        repo.save(
            {
                "review_id": "rev_2",
                "task_id": "task_1",
                "reviewer_id": "coach_1",
                "reviewer_role": "COACH",
                "evaluatee_id": "u1",
                "ratings": {"overall": 4},
                "comment": "守时",
            }
        )
        repo.save(
            {
                "review_id": "rev_3",
                "task_id": "task_2",
                "reviewer_id": "u2",
                "reviewer_role": "STUDENT",
                "evaluatee_id": "coach_2",
                "ratings": {},
                "comment": "",
            }
        )

        rows = repo.find_by_task("task_1")
        assert [r["reviewer_role"] for r in rows] == ["STUDENT", "COACH"]
        assert rows[0]["ratings"] == {"overall": 5}
        assert repo.find_by_task("task_missing") == []
        assert repo.find_by_id("rev_3")["task_id"] == "task_2"

    def test_duplicate_role_rejected(self, pg_bundle):
        import pytest

        repo = pg_bundle.review_repo
        record = {
            "review_id": "rev_dup_1",
            "task_id": "task_dup",
            "reviewer_id": "u1",
            "reviewer_role": "STUDENT",
            "evaluatee_id": "coach_1",
            "ratings": {"overall": 5},
            "comment": "",
        }
        repo.save(record)
        with pytest.raises(ValueError):
            repo.save({**record, "review_id": "rev_dup_2"})
        assert len(repo.find_by_task("task_dup")) == 1

    def test_review_survives_new_repository_instance(self, pg_bundle):
        """模拟重启：新仓储实例仍可读到历史评价。"""
        from umcp_core.shared.review.repository import PostgresReviewRepository

        pg_bundle.review_repo.save(
            {
                "review_id": "rev_persist",
                "task_id": "task_persist",
                "reviewer_id": "u1",
                "reviewer_role": "STUDENT",
                "evaluatee_id": "coach_1",
                "ratings": {"overall": 5},
                "comment": "重启前",
            }
        )

        new_repo = PostgresReviewRepository(pg_bundle.SessionFactory)
        rows = new_repo.find_by_task("task_persist")
        assert len(rows) == 1
        assert rows[0]["comment"] == "重启前"


class TestPostgresMessageRepository:
    """站内信仓储：会话与消息落库，重启后仍可读取。"""

    def test_bundle_provides_message_repo(self, pg_bundle):
        from umcp_core.shared.messaging.repository import PostgresMessageRepository

        assert isinstance(pg_bundle.message_repo, PostgresMessageRepository)

    def test_get_or_create_conversation_is_idempotent(self, pg_bundle):
        repo = pg_bundle.message_repo
        first = repo.get_or_create_conversation("u1", "u2", task_id="task_1")
        # 双方顺序颠倒也应复用同一会话，并补上关联订单
        second = repo.get_or_create_conversation("u2", "u1")

        assert second["conversation_id"] == first["conversation_id"]
        assert second["task_id"] == "task_1"

    def test_send_list_and_unread(self, pg_bundle):
        repo = pg_bundle.message_repo
        conv = repo.get_or_create_conversation("u1", "u2")
        conv_id = conv["conversation_id"]

        repo.append_message(conv_id, "u1", "师傅您好，我在小区南门")

        # 接收方（u2）未读 1，发送方（u1）未读 0
        convs_u2 = repo.list_conversations("u2")
        assert len(convs_u2) == 1
        assert convs_u2[0]["unread_count"] == 1
        assert convs_u2[0]["last_message"]["content"] == "师傅您好，我在小区南门"
        assert repo.list_conversations("u1")[0]["unread_count"] == 0

        # 读取后未读清零
        messages = repo.list_messages(conv_id)
        assert len(messages) == 1
        repo.mark_read(conv_id, "u2")
        assert repo.list_conversations("u2")[0]["unread_count"] == 0

        # 双向回复
        repo.append_message(conv_id, "u2", "收到，五分钟后到")
        assert repo.list_conversations("u1")[0]["unread_count"] == 1
        assert [m["content"] for m in repo.list_messages(conv_id)] == [
            "师傅您好，我在小区南门",
            "收到，五分钟后到",
        ]

    def test_messages_survive_new_repository_instance(self, pg_bundle):
        """模拟服务重启：新仓储实例仍可读到会话与历史消息。"""
        from umcp_core.shared.messaging.repository import PostgresMessageRepository

        conv = pg_bundle.message_repo.get_or_create_conversation("u1", "u2", "task_1")
        pg_bundle.message_repo.append_message(conv["conversation_id"], "u1", "重启前的消息")

        restarted = PostgresMessageRepository(pg_bundle.SessionFactory)
        convs = restarted.list_conversations("u2")
        assert len(convs) == 1
        assert convs[0]["conversation_id"] == conv["conversation_id"]
        assert convs[0]["task_id"] == "task_1"
        assert convs[0]["last_message"]["content"] == "重启前的消息"
        assert convs[0]["unread_count"] == 1
        assert restarted.list_messages(conv["conversation_id"])[0]["content"] == "重启前的消息"


