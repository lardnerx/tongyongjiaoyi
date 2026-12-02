"""司机业务偏好 router（个人中心勾选可接业务）。"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from umcp_core.core.base import User
from umcp_core.server import UMCPServer
from umcp_core.transport.deps import get_current_user, get_server
from umcp_core.transport.errors import NotFoundError, ValidationError
from umcp_core.transport.schemas import Envelope, ok

from ..preferences import (
    business_options,
    save_selected_business_types,
    selected_business_types,
)

router = APIRouter(prefix="/api/v1/escort", tags=["escort-preferences"])


class PreferencesRequest(BaseModel):
    """业务偏好：service_types 为空列表表示暂不接单，None 表示恢复全部业务。"""

    service_types: list[str] | None = None


@router.get("/coach/preferences", response_model=Envelope)
async def get_coach_preferences(
    server: UMCPServer = Depends(get_server),
    current_user: User = Depends(get_current_user),
) -> Envelope:
    """返回司机勾选的业务与当前可选业务（陪驾 + 已上架服务类型）。"""
    rule_config = getattr(server, "rule_config", None)
    selected = selected_business_types(server, current_user.user_id)
    return ok(
        {
            "service_types": sorted(selected) if selected is not None else None,
            "options": business_options(rule_config),
        }
    )


@router.put("/coach/preferences", response_model=Envelope)
async def update_coach_preferences(
    req: PreferencesRequest,
    server: UMCPServer = Depends(get_server),
    current_user: User = Depends(get_current_user),
) -> Envelope:
    """保存司机业务勾选：抢单大厅只展示勾选业务对应的订单。"""
    rule_config = getattr(server, "rule_config", None)
    allowed = {item["code"] for item in business_options(rule_config)}
    if req.service_types is not None:
        unknown = [code for code in req.service_types if code not in allowed]
        if unknown:
            raise ValidationError(
                message=f"不支持的业务类型：{'、'.join(unknown)}"
            )
    try:
        selected = save_selected_business_types(
            server, current_user.user_id, req.service_types
        )
    except ValueError as e:
        raise NotFoundError(message=str(e)) from e
    return ok(
        {
            "service_types": sorted(selected) if selected is not None else None,
            "options": business_options(rule_config),
        }
    )
