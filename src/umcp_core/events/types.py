"""事件类型定义。"""

from __future__ import annotations

from enum import Enum


class EventType(str, Enum):
    """标准事件类型。

    所有层通过事件总线解耦，L6 的异常检测、L7 的规则审计都通过订阅事件实现。
    """

    # 任务生命周期
    TASK_PUBLISHED = "task.published"
    TASK_ASSIGNED = "task.assigned"
    TASK_COMPLETED = "task.completed"
    TASK_CANCELLED = "task.cancelled"

    # 匹配
    MATCH_PROPOSED = "match.proposed"
    MATCH_ACCEPTED = "match.accepted"
    MATCH_REJECTED = "match.rejected"

    # 支付
    PAYMENT_HELD = "payment.held"
    PAYMENT_CAPTURED = "payment.captured"
    PAYMENT_REFUNDED = "payment.refunded"

    # 信任
    EVALUATION_SUBMITTED = "evaluation.submitted"
    TRUST_UPDATED = "trust.updated"

    # 治理与异常
    ANOMALY_DETECTED = "anomaly.detected"
    RULE_TRIGGERED = "rule.triggered"
    DISPUTE_OPENED = "dispute.opened"
    DISPUTE_RESOLVED = "dispute.resolved"

    # 资源生命周期（阶段五B 扩展）
    RESOURCE_REGISTERED = "resource.registered"
    RESOURCE_STATUS_CHANGED = "resource.status_changed"

    # 交易生命周期（阶段五B 扩展）
    DEAL_CREATED = "deal.created"
    DEAL_PAID = "deal.paid"
    DEAL_IN_SERVICE = "deal.in_service"
    DEAL_COMPLETED = "deal.completed"
    DEAL_DISPUTED = "deal.disputed"
    DEAL_CANCELLED = "deal.cancelled"
    DEAL_RESOLVED = "deal.resolved"

    # 复合任务编排（阶段四C）
    SUBTASK_COMPLETED = "subtask.completed"
    SUBTASK_CANCELLED = "subtask.cancelled"
    COMPOSITE_COMPLETED = "composite.completed"
    COMPOSITE_FAILED = "composite.failed"

    # 评价（陪驾 MVP 扩展）
    REVIEW_SUBMITTED = "review.submitted"

    # 好友（陪驾 MVP 扩展）
    FRIEND_REQUEST_CREATED = "friend_request.created"
    FRIEND_REQUEST_ACCEPTED = "friend_request.accepted"
    FRIEND_REQUEST_REJECTED = "friend_request.rejected"
    FRIEND_REMOVED = "friend.removed"

    # 站内信（司机与客户沟通）
    MESSAGE_CREATED = "message.created"

    # 签到签退（陪驾 MVP 扩展）
    CHECK_IN = "check_in"
    CHECK_OUT = "check_out"

    # 实时单抢单（阶段三扩展）
    TASK_CLAIMED = "task.claimed"
    TASK_IN_SERVICE = "task.in_service"
    TASK_ARRIVED = "task.arrived"

    # 预约单确认（阶段三扩展）
    DEAL_CONFIRMED = "deal.confirmed"
    DEAL_REJECTED = "deal.rejected"

    # 支付（陪驾 MVP 扩展）
    PAYMENT_PAID = "payment.paid"
