"""管理员服务类型管理 router。

服务类型目录持久化在规则配置 ``escort.service.catalog``：
- 新增：名称、服务项目、价格；
- 修改：同上；
- 删除：下架（保留历史订单快照，可恢复）。
用户端服务页与下单页读取同一目录，不再硬编码品类与价目。
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from umcp_core.core.base import User
from umcp_core.server import UMCPServer
from umcp_core.transport.deps import get_server, require_admin
from umcp_core.transport.errors import IllegalStateError, NotFoundError
from umcp_core.transport.schemas import Envelope, ok

from ..services import (
    create_catalog_item,
    service_catalog,
    set_catalog_status,
    update_catalog_item,
)

router = APIRouter(prefix="/api/v1/admin/escort", tags=["admin-escort-services"])


class ServiceItemRequest(BaseModel):
    """服务类型新增/修改请求。"""

    name: str = Field(min_length=1, max_length=40)
    price: float = Field(ge=0)
    description: str = Field(default="", max_length=200)
    items: list[str] = Field(default_factory=list)
    item_label: str | None = Field(default=None, max_length=20)


def _rule_config(server: UMCPServer):
    """取规则配置中心，未注册时报错（服务目录依赖它持久化）。"""
    rule_config = getattr(server, "rule_config", None)
    if rule_config is None:
        raise IllegalStateError(message="规则配置中心未注册")
    return rule_config


@router.get("/services", response_model=Envelope)
async def list_service_items(
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """服务类型列表（含已下架，供后台管理）。"""
    return ok(data=service_catalog(_rule_config(server), visible_only=False))


@router.post("/services", response_model=Envelope)
async def create_service_item(
    req: ServiceItemRequest,
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """新增服务类型，默认上架并在用户端展示。"""
    item = create_catalog_item(
        _rule_config(server),
        name=req.name,
        price=req.price,
        description=req.description,
        items=req.items,
        item_label=req.item_label or "服务项目",
        updated_by=admin.user_id,
    )
    return ok(item)


@router.put("/services/{code}", response_model=Envelope)
async def update_service_item(
    code: str,
    req: ServiceItemRequest,
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """修改服务类型的名称、服务项目与价格。"""
    item = update_catalog_item(
        _rule_config(server),
        code,
        name=req.name,
        price=req.price,
        description=req.description,
        items=req.items,
        item_label=req.item_label,
        updated_by=admin.user_id,
    )
    if item is None:
        raise NotFoundError(message=f"服务类型 {code} 不存在")
    return ok(item)


@router.delete("/services/{code}", response_model=Envelope)
async def delete_service_item(
    code: str,
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """删除服务类型（下架）：用户端不再展示，已下单订单不受影响。"""
    item = set_catalog_status(
        _rule_config(server),
        code,
        enabled=False,
        visible=False,
        updated_by=admin.user_id,
        reason="删除服务类型（下架）",
    )
    if item is None:
        raise NotFoundError(message=f"服务类型 {code} 不存在")
    return ok(item)


@router.post("/services/{code}/restore", response_model=Envelope)
async def restore_service_item(
    code: str,
    server: UMCPServer = Depends(get_server),
    admin: User = Depends(require_admin),
) -> Envelope:
    """恢复已下架的服务类型（重新上架并展示）。"""
    item = set_catalog_status(
        _rule_config(server),
        code,
        enabled=True,
        visible=True,
        updated_by=admin.user_id,
        reason="恢复服务类型",
    )
    if item is None:
        raise NotFoundError(message=f"服务类型 {code} 不存在")
    return ok(item)
