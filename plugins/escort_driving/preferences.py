"""司机业务范围偏好。

司机在个人中心勾选可接的业务（陪驾 + 后台上架的服务类型），抢单大厅与
订单推送据此过滤，未设置偏好时默认接收全部业务。
"""
from __future__ import annotations

from typing import Any, Iterable

PREFERENCE_KEY = "service_types"
# 陪驾不是服务目录项（由陪驾计价规则管理），用固定编码参与业务勾选
ESCORT_BUSINESS_CODE = "escort"


def business_options(config: Any = None) -> list[dict[str, str]]:
    """可选业务列表：陪驾 + 当前上架且展示的服务类型。"""
    from .services import service_catalog

    options = [
        {"code": ESCORT_BUSINESS_CODE, "name": "陪驾", "kind": "escort"}
    ]
    for item in service_catalog(config):
        options.append(
            {
                "code": item["code"],
                "name": item["name"],
                "kind": "service",
            }
        )
    return options


def selected_business_types(server: Any, user_id: str) -> set[str] | None:
    """读取司机勾选的业务；None 表示未设置（默认全部业务）。"""
    repo = getattr(server, "user_repo", None)
    if repo is None or not user_id:
        return None
    user = repo.find_by_id(user_id)
    if user is None:
        return None
    raw = (user.metadata or {}).get(PREFERENCE_KEY)
    if raw is None or not isinstance(raw, list):
        return None
    return {str(code) for code in raw}


def matches_business(
    selected: set[str] | None, service_type: str | None
) -> bool:
    """订单是否落在司机勾选的业务范围内。"""
    if selected is None:
        return True
    return (service_type or ESCORT_BUSINESS_CODE) in selected


def save_selected_business_types(
    server: Any, user_id: str, codes: Iterable[str] | None
) -> list[str] | None:
    """保存司机业务勾选；codes=None 表示恢复默认（全部业务）。"""
    repo = getattr(server, "user_repo", None)
    if repo is None:
        raise RuntimeError("用户仓储未注册")
    user = repo.find_by_id(user_id)
    if user is None:
        raise ValueError("用户不存在")
    metadata = user.metadata or {}
    if codes is None:
        metadata.pop(PREFERENCE_KEY, None)
        user.metadata = metadata
        repo.save(user)
        return None
    cleaned: list[str] = []
    for code in codes:
        text = str(code).strip()
        if text and text not in cleaned:
            cleaned.append(text)
    metadata[PREFERENCE_KEY] = cleaned
    user.metadata = metadata
    repo.save(user)
    return cleaned
