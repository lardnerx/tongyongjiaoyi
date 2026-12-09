"""管理员订单管理 router（列表、筛选、详情、强制取消）。"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query

from umcp_core.core.base import User
from umcp_core.core.task import TaskStatus
from umcp_core.server import UMCPServer
from umcp_core.transport.deps import get_server, require_admin
from umcp_core.transport.errors import IllegalStateError, NotFoundError
from umcp_core.transport.schemas import Envelope, ok

from .orders import _latest_deal, _order_type_of, _task_to_order_info

router = APIRouter(prefix="/api/v1/admin/escort", tags=["admin-escort-orders"])

# 订单状态展示顺序（前端筛选标签同序）
_ORDER_STATUSES = (
    "draft",
    "published",
    "matching",
    "assigned",
    "arrived",
    "in_progress",
    "completed",
    "cancelled",
)


def _status_of(task: Any) -> str:
    return str(getattr(task, "status", ""))


def _matches_keyword(info: dict[str, Any], keyword: str) -> bool:
    """订单号/用户/司机/地址模糊搜索。"""
    haystack = " ".join(
        str(info.get(field) or "")
        for field in (
            "task_id",
            "order_no",
            "demander_id",
            "demander_name",
            "assigned_resource_id",
            "assigned_resource_name",
            "origin_address",
            "service_name",
        )
    ).lower()
    return keyword in haystack


@router.get("/orders", response_model=Envelope)
async def list_orders(
    status: str | None = Query(default=None),
    order_type: str | None = Query(default=None),
    service_type: str | None = Query(default=None),
    keyword: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """订单列表：支持状态/订单类型/服务类型/关键词筛选，按下单时间倒序。"""
    tasks = [
        task
        for task in server.task_repo.list_all()
        if task.domain_tag.value == "escort"
    ]

    # 各状态总量按全量订单统计，供前端标签展示
    status_counts = {name: 0 for name in _ORDER_STATUSES}
    for task in tasks:
        key = _status_of(task)
        status_counts[key] = status_counts.get(key, 0) + 1

    status = (status or "").strip()
    order_type = (order_type or "").strip()
    service_type = (service_type or "").strip()
    keyword = (keyword or "").strip().lower()

    infos: list[dict[str, Any]] = []
    for task in tasks:
        if status and _status_of(task) != status:
            continue
        if order_type and _order_type_of(task) != order_type:
            continue
        if service_type and str(task.structured_fields.get("service_type") or "") != service_type:
            continue
        info = _task_to_order_info(task, server).model_dump()
        if keyword and not _matches_keyword(info, keyword):
            continue
        infos.append(info)

    infos.sort(key=lambda item: item.get("created_at") or "", reverse=True)
    total = len(infos)
    start = (page - 1) * page_size
    return ok(
        {
            "items": infos[start : start + page_size],
            "total": total,
            "page": page,
            "page_size": page_size,
            "status_counts": status_counts,
        }
    )


@router.get("/orders/{task_id}", response_model=Envelope)
async def get_order(
    task_id: str,
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """订单详情：含订单信息与最新交易状态。"""
    task = server.task_repo.find_by_id(task_id)
    if task is None or task.domain_tag.value != "escort":
        raise NotFoundError(message=f"订单 {task_id} 不存在")
    data = _task_to_order_info(task, server).model_dump()
    deal = _latest_deal(server, task_id)
    data["deal"] = (
        {
            "deal_id": deal.deal_id,
            "status": deal.status,
            "final_amount": deal.final_amount,
        }
        if deal is not None
        else None
    )
    return ok(data)


@router.post("/orders/{task_id}/cancel", response_model=Envelope)
async def cancel_order(
    task_id: str,
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """管理员强制取消订单：不扣信用分，已支付款项按原路退款。

    仅允许取消尚未开始履约的订单；服务中/已完成订单不可取消。
    """
    task = server.task_repo.find_by_id(task_id)
    if task is None or task.domain_tag.value != "escort":
        raise NotFoundError(message=f"订单 {task_id} 不存在")
    if task.status in (TaskStatus.IN_PROGRESS, TaskStatus.COMPLETED):
        raise IllegalStateError(message=f"订单状态 {task.status} 不允许强制取消")

    if task.status != TaskStatus.CANCELLED:
        task.bind_event_bus(server.event_bus)
        try:
            task.cancel()
        except (RuntimeError, ValueError) as e:
            raise IllegalStateError(message=str(e)) from e
        task.structured_fields["cancelled_by"] = admin.user_id
        server.task_repo.save(task)

    # 取消关联交易并退款（已支付的定金/报价原路退回）
    payment_service = getattr(server, "payment_service", None)
    for deal in server.deal_repo.find_by_task(task_id):
        if deal.status in ("pending", "active"):
            deal.bind_event_bus(server.event_bus)
            try:
                deal.cancel()
                server.deal_repo.save(deal)
            except (RuntimeError, ValueError):
                pass
        if payment_service is not None:
            for record in payment_service.repo.find_by_deal(deal.deal_id):
                if record["status"] == "paid":
                    try:
                        payment_service.refund(
                            payment_id=record["payment_id"],
                            amount=record["amount"],
                            reason="管理员强制取消订单",
                        )
                    except Exception:
                        pass

    return ok(_task_to_order_info(task, server).model_dump())
