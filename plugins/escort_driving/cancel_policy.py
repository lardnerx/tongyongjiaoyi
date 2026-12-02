"""订单类别与取消/超时策略（单一事实源）。

订单类别（order_kind）只有两种：
- ``escort``：陪驾单，按小时计费，支持实时单与预约单；
- ``service``：上门、应急与车辆服务单（补胎/搭电/充电/维修/宠物/家政/车辆养护/车业代理），只走实时抢单。

超时与取消策略按类别读取规则配置，运营可在规则中心覆盖：

- 陪驾：``escort.cancel.realtime.timeout_seconds`` /
  ``escort.cancel.realtime.expand_after_seconds`` /
  ``escort.cancel.realtime.after_assign_penalty``
- 服务：``escort.cancel.service.timeout_seconds`` /
  ``escort.cancel.service.expand_after_seconds`` /
  ``escort.cancel.service.after_assign_penalty``

陪驾沿用历史键名 ``escort.cancel.realtime.*``（不改名，避免存量运营配置失效），
服务单策略新增 ``escort.cancel.service.*``。预约单罚分梯度仍由
``escort.cancel.scheduled.penalty_tiers`` 控制，仅适用于陪驾预约单。
"""
from __future__ import annotations

from typing import Any

ORDER_KIND_ESCORT = "escort"
ORDER_KIND_SERVICE = "service"
ORDER_KINDS: tuple[str, ...] = (ORDER_KIND_ESCORT, ORDER_KIND_SERVICE)

# 类别 → 规则键前缀
_CANCEL_RULE_PREFIX: dict[str, str] = {
    ORDER_KIND_ESCORT: "escort.cancel.realtime",
    ORDER_KIND_SERVICE: "escort.cancel.service",
}

# 类别默认策略：陪驾 5 分钟超时/30 秒扩圈、接单后取消不罚分；
# 服务单 10 分钟超时/60 秒扩圈、接单后取消罚 1 分（司机已出发，成本更高）。
_CANCEL_DEFAULTS: dict[str, dict[str, float]] = {
    ORDER_KIND_ESCORT: {
        "timeout_seconds": 300,
        "expand_after_seconds": 30,
        "after_assign_penalty": 0.0,
    },
    ORDER_KIND_SERVICE: {
        "timeout_seconds": 600,
        "expand_after_seconds": 60,
        "after_assign_penalty": 1.0,
    },
}


def normalize_order_kind(
    kind: str | None, service_type: str | None = None
) -> str:
    """归一化订单类别：历史订单按 service_type 是否存在回退。"""
    if kind in ORDER_KINDS:
        return str(kind)
    return ORDER_KIND_SERVICE if service_type else ORDER_KIND_ESCORT


def _number(config: Any, key: str, default: float) -> float:
    """读取数值型规则，缺失或非法时用默认值。"""
    if config is None:
        return default
    value = config.get(key, default=default)
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def cancel_policy(kind: str, config: Any = None) -> dict[str, float]:
    """返回指定类别的取消策略（超时、扩圈、接单后取消罚分）。"""
    kind = normalize_order_kind(kind)
    prefix = _CANCEL_RULE_PREFIX[kind]
    defaults = _CANCEL_DEFAULTS[kind]
    return {
        "timeout_seconds": int(
            _number(
                config,
                f"{prefix}.timeout_seconds",
                defaults["timeout_seconds"],
            )
        ),
        "expand_after_seconds": int(
            _number(
                config,
                f"{prefix}.expand_after_seconds",
                defaults["expand_after_seconds"],
            )
        ),
        "after_assign_penalty": _number(
            config,
            f"{prefix}.after_assign_penalty",
            defaults["after_assign_penalty"],
        ),
    }
