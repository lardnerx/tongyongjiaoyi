"""应急/上门/车辆服务目录（行业主数据唯一事实源）。

服务品类（名称、项目、价目、上架状态）统一由规则配置 ``escort.service.catalog``
持久化管理：

- 后台「服务类型管理」可新增/修改/删除（删除为下架，保留历史订单快照）；
- 用户端服务页、下单页按目录中「上架且展示」的品类渲染；
- 下单校验、L4 计价从同一目录读取，运营调价无需改代码。

``SERVICE_OFFERINGS`` 仅作为首次运行的种子数据，后续以规则配置为准。
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Any, Iterable

# 服务目录规则键：值为目录项数组，后台写入、前端读取
CATALOG_RULE_KEY = "escort.service.catalog"
CATALOG_CATEGORY = "escort.service"
CATALOG_DESCRIPTION = "服务类型目录（名称、服务项目、价格、上架状态）"

# 前台默认展示的品类：其余品类保留可下单能力（兼容旧入口与历史订单），但不在用户端展示
# 应急三件套（补胎/搭电/补电）默认上架，用户端合并为「应急车服」一个入口展示
_VISIBLE_BY_DEFAULT = {
    "tire",
    "jump_start",
    "charge",
    "vehicle_care",
    "vehicle_agency",
}

_QUANTITY_MODES = ("fixed", "hours", "minutes")


@dataclass(frozen=True)
class ServiceOffering:
    """单个服务品类的定义。"""

    code: str
    group: str  # emergency=应急服务，home=上门服务，vehicle=车辆服务，custom=后台新增
    name: str
    unit: str  # 次 / 分钟 / 小时
    default_price: float
    description: str
    # fixed=数量固定 1 次；minutes=按分钟（10 分钟步进）；hours=按小时
    quantity_mode: str = "fixed"
    default_quantity: float = 1.0
    quantity_options: tuple[float, ...] = ()
    min_quantity: float = 1.0
    max_quantity: float = 1.0
    item_label: str | None = None
    item_options: tuple[str, ...] = ()
    # 该品类抢单所需的 L2 资质（仅作目录说明，抢单不再按品类拦截）
    required_credentials: tuple[str, ...] = ()


SERVICE_OFFERINGS: tuple[ServiceOffering, ...] = (
    ServiceOffering(
        code="tire",
        group="emergency",
        name="补胎",
        unit="次",
        default_price=50.0,
        description="道路现场补胎、换胎",
        required_credentials=("roadside_assistance",),
    ),
    ServiceOffering(
        code="jump_start",
        group="emergency",
        name="搭电",
        unit="次",
        default_price=50.0,
        description="电瓶亏电快速搭电",
        required_credentials=("roadside_assistance",),
    ),
    ServiceOffering(
        code="charge",
        group="emergency",
        name="补电",
        unit="分钟",
        default_price=3.0,
        description="新能源车移动应急补电，30 元/10 分钟",
        quantity_mode="minutes",
        default_quantity=10.0,
        quantity_options=(10.0, 20.0, 30.0, 60.0),
        min_quantity=10.0,
        max_quantity=600.0,
        required_credentials=("roadside_assistance",),
    ),
    ServiceOffering(
        code="repair",
        group="home",
        name="及时维修",
        unit="次",
        default_price=80.0,
        description="水管、电路、门锁等家庭急修",
        item_label="维修项目",
        item_options=("水管维修", "电路维修", "门锁维修", "其他"),
        required_credentials=("maintenance",),
    ),
    ServiceOffering(
        code="pet",
        group="home",
        name="即时宠物",
        unit="次",
        default_price=60.0,
        description="上门喂养、遛狗、宠物洗护",
        item_label="服务内容",
        item_options=("上门遛狗", "上门喂养", "宠物洗护"),
        required_credentials=("pet_care",),
    ),
    ServiceOffering(
        code="housekeeping",
        group="home",
        name="即时家政",
        unit="小时",
        default_price=50.0,
        description="日常保洁、深度清洁、家电清洗",
        quantity_mode="hours",
        default_quantity=2.0,
        quantity_options=(1.0, 2.0, 3.0, 4.0),
        min_quantity=1.0,
        max_quantity=8.0,
        item_label="服务内容",
        item_options=("日常保洁", "深度清洁", "家电清洗"),
        required_credentials=("housekeeping",),
    ),
    ServiceOffering(
        code="vehicle_care",
        group="vehicle",
        name="车辆养护",
        unit="次",
        default_price=120.0,
        description="漆面恢复、车面清洁、更换机油与滤芯、车机安装",
        item_label="养护项目",
        item_options=("漆面恢复", "车面清洁", "更换机油", "更换滤芯", "车机安装"),
        required_credentials=("vehicle_care",),
    ),
    ServiceOffering(
        code="vehicle_agency",
        group="vehicle",
        name="车业代理",
        unit="次",
        default_price=100.0,
        description="代理年检、代理违章处理、代理保险",
        item_label="代理项目",
        item_options=("代理年检", "代理违章", "代理保险"),
        required_credentials=("vehicle_agency",),
    ),
)

SERVICE_NAMES: dict[str, str] = {item.code: item.name for item in SERVICE_OFFERINGS}
DEFAULT_SERVICE_UNIT_PRICES: dict[str, float] = {
    item.code: item.default_price for item in SERVICE_OFFERINGS
}

# 资质中文名：用于抢单准入拒绝提示
CREDENTIAL_LABELS: dict[str, str] = {
    "coach_license": "教练资质",
    "roadside_assistance": "道路救援资质",
    "maintenance": "维修资质",
    "pet_care": "宠物服务资质",
    "housekeeping": "家政服务资质",
    "vehicle_care": "车辆养护资质",
    "vehicle_agency": "车业代理资质",
}


def credential_label(code: str) -> str:
    """资质中文名，未知资质回退为原始编码。"""
    return CREDENTIAL_LABELS.get(code, code)


# ---------------------------------------------------------------------------
# 目录读写
# ---------------------------------------------------------------------------


def _as_float(value: Any, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _as_int(value: Any, default: int) -> int:
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _clean_items(raw: Any) -> list[str]:
    """服务项目去空、去重并保持顺序。"""
    if not isinstance(raw, (list, tuple)):
        return []
    items: list[str] = []
    for entry in raw:
        text = str(entry).strip()
        if text and text not in items:
            items.append(text)
    return items


def _default_catalog() -> list[dict[str, Any]]:
    """首次运行的种子目录：旧品类保留但不在用户端展示。"""
    catalog: list[dict[str, Any]] = []
    for index, offering in enumerate(SERVICE_OFFERINGS):
        catalog.append(
            {
                "code": offering.code,
                "group": offering.group,
                "name": offering.name,
                "unit": offering.unit,
                "unit_price": offering.default_price,
                "description": offering.description,
                "item_label": offering.item_label,
                "item_options": list(offering.item_options),
                "quantity_mode": offering.quantity_mode,
                "default_quantity": offering.default_quantity,
                "quantity_options": list(offering.quantity_options),
                "min_quantity": offering.min_quantity,
                "max_quantity": offering.max_quantity,
                "required_credentials": list(offering.required_credentials),
                "enabled": True,
                "visible": offering.code in _VISIBLE_BY_DEFAULT,
                "sort": index,
            }
        )
    return catalog


def _normalize_item(raw: Any, index: int) -> dict[str, Any] | None:
    """把配置中的目录项归一化；缺少 code/name 的脏数据直接丢弃。"""
    if not isinstance(raw, dict):
        return None
    code = str(raw.get("code") or "").strip()
    name = str(raw.get("name") or "").strip()
    if not code or not name:
        return None
    # 兼容历史目录：充电已更名为补电
    if code == "charge" and name == "充电":
        name = "补电"
    quantity_mode = str(raw.get("quantity_mode") or "fixed").strip()
    if quantity_mode not in _QUANTITY_MODES:
        quantity_mode = "fixed"
    quantity_options = [
        _as_float(value, 0.0)
        for value in (raw.get("quantity_options") or [])
        if _as_float(value, 0.0) > 0
    ]
    item_options = _clean_items(
        raw.get("item_options", raw.get("items"))
    )
    item_label = raw.get("item_label")
    if item_options and not item_label:
        item_label = "服务项目"
    if not item_options:
        item_label = None
    return {
        "code": code,
        "group": str(raw.get("group") or "custom"),
        "name": name,
        "unit": str(raw.get("unit") or "次"),
        "unit_price": max(_as_float(raw.get("unit_price", raw.get("price")), 0.0), 0.0),
        "description": str(raw.get("description") or ""),
        "item_label": item_label,
        "item_options": item_options,
        "quantity_mode": quantity_mode,
        "default_quantity": _as_float(raw.get("default_quantity"), 1.0) or 1.0,
        "quantity_options": quantity_options,
        "min_quantity": _as_float(raw.get("min_quantity"), 1.0),
        "max_quantity": _as_float(raw.get("max_quantity"), 1.0),
        "required_credentials": _clean_items(raw.get("required_credentials")),
        "enabled": bool(raw.get("enabled", True)),
        "visible": bool(raw.get("visible", True)),
        "sort": _as_int(raw.get("sort"), index),
    }


def load_catalog(config: Any = None) -> list[dict[str, Any]]:
    """读取完整服务目录（含已下架/未展示品类），未配置时返回种子目录。"""
    raw = None
    if config is not None:
        raw = config.get(CATALOG_RULE_KEY, default=None)
    if not isinstance(raw, list) or not raw:
        return _default_catalog()
    catalog: list[dict[str, Any]] = []
    for index, entry in enumerate(raw):
        item = _normalize_item(entry, index)
        if item is not None:
            catalog.append(item)
    if not catalog:
        return _default_catalog()
    catalog.sort(key=lambda item: item["sort"])
    return catalog


def save_catalog(
    config: Any,
    catalog: Iterable[dict[str, Any]],
    *,
    updated_by: str | None = None,
    reason: str = "服务目录更新",
) -> list[dict[str, Any]]:
    """保存完整服务目录到规则配置中心。"""
    if config is None:
        raise RuntimeError("规则配置中心未注册")
    normalized: list[dict[str, Any]] = []
    seen: set[str] = set()
    for index, entry in enumerate(catalog):
        item = _normalize_item(entry, index)
        if item is None or item["code"] in seen:
            continue
        seen.add(item["code"])
        normalized.append(item)
    config.set(
        key=CATALOG_RULE_KEY,
        value=normalized,
        updated_by=updated_by,
        category=CATALOG_CATEGORY,
        description=CATALOG_DESCRIPTION,
        reason=reason,
    )
    return normalized


def find_catalog_item(code: str, config: Any = None) -> dict[str, Any] | None:
    """按品类编码查找目录项（含已下架）。"""
    return next(
        (item for item in load_catalog(config) if item["code"] == code), None
    )


def create_catalog_item(
    config: Any,
    *,
    name: str,
    price: float,
    description: str = "",
    items: Iterable[str] = (),
    item_label: str | None = "服务项目",
    updated_by: str | None = None,
) -> dict[str, Any]:
    """新增服务类型，返回落库后的目录项。"""
    catalog = load_catalog(config)
    code = f"svc_{uuid.uuid4().hex[:8]}"
    while any(item["code"] == code for item in catalog):
        code = f"svc_{uuid.uuid4().hex[:8]}"
    item_options = _clean_items(items)
    item = _normalize_item(
        {
            "code": code,
            "group": "custom",
            "name": name,
            "unit": "次",
            "unit_price": price,
            "description": description,
            "item_label": (item_label or "服务项目") if item_options else None,
            "item_options": item_options,
            "enabled": True,
            "visible": True,
            "sort": max((entry["sort"] for entry in catalog), default=-1) + 1,
        },
        len(catalog),
    )
    assert item is not None
    catalog.append(item)
    save_catalog(config, catalog, updated_by=updated_by, reason="新增服务类型")
    return item


def update_catalog_item(
    config: Any,
    code: str,
    *,
    name: str | None = None,
    price: float | None = None,
    description: str | None = None,
    items: Iterable[str] | None = None,
    item_label: str | None = None,
    updated_by: str | None = None,
) -> dict[str, Any] | None:
    """修改服务类型（名称/价格/服务项目/说明），返回更新后的目录项。"""
    catalog = load_catalog(config)
    target = next((item for item in catalog if item["code"] == code), None)
    if target is None:
        return None
    if name is not None and name.strip():
        target["name"] = name.strip()
    if price is not None:
        target["unit_price"] = max(float(price), 0.0)
    if description is not None:
        target["description"] = description.strip()
    if items is not None:
        target["item_options"] = _clean_items(items)
        if target["item_options"]:
            target["item_label"] = (item_label or target["item_label"] or "服务项目")
        else:
            target["item_label"] = None
    elif item_label is not None and target["item_options"]:
        target["item_label"] = item_label.strip() or target["item_label"]
    save_catalog(config, catalog, updated_by=updated_by, reason="修改服务类型")
    return target


def set_catalog_status(
    config: Any,
    code: str,
    *,
    enabled: bool,
    visible: bool | None = None,
    updated_by: str | None = None,
    reason: str = "服务类型上下架",
) -> dict[str, Any] | None:
    """上架/下架服务类型：下架后不可下单、不在用户端展示。"""
    catalog = load_catalog(config)
    target = next((item for item in catalog if item["code"] == code), None)
    if target is None:
        return None
    target["enabled"] = bool(enabled)
    target["visible"] = bool(enabled if visible is None else visible)
    save_catalog(config, catalog, updated_by=updated_by, reason=reason)
    return target


# ---------------------------------------------------------------------------
# 目录消费（下单/计价/前端展示）
# ---------------------------------------------------------------------------


def _offering_from_item(item: dict[str, Any]) -> ServiceOffering:
    return ServiceOffering(
        code=item["code"],
        group=item["group"],
        name=item["name"],
        unit=item["unit"],
        default_price=float(item["unit_price"]),
        description=item["description"],
        quantity_mode=item["quantity_mode"],
        default_quantity=float(item["default_quantity"]),
        quantity_options=tuple(float(v) for v in item["quantity_options"]),
        min_quantity=float(item["min_quantity"]),
        max_quantity=float(item["max_quantity"]),
        item_label=item["item_label"],
        item_options=tuple(item["item_options"]),
        required_credentials=tuple(item["required_credentials"]),
    )


def get_offering(
    code: str, config: Any = None, *, include_disabled: bool = False
) -> ServiceOffering | None:
    """按服务类型取目录项；默认只返回已上架品类。"""
    item = find_catalog_item(code, config)
    if item is None:
        return None
    if not include_disabled and not item["enabled"]:
        return None
    return _offering_from_item(item)


def service_unit_price(code: str, config: Any = None) -> float:
    """服务单价（元/次、元/分钟或元/小时），取后台配置的目录价。"""
    item = find_catalog_item(code, config)
    if item is not None:
        return float(item["unit_price"])
    return 0.0


def service_amount(
    code: str, quantity: float | int | None, config: Any = None
) -> float:
    """服务金额 = 单价 × 数量。"""
    return round(service_unit_price(code, config) * float(quantity or 0), 2)


def validate_service_item(
    offering: ServiceOffering, item: str | None
) -> str | None:
    """校验服务内容是否属于目录项；无内容选项的品类忽略该字段。"""
    if not offering.item_options:
        return None
    if not item:
        return None
    if item not in offering.item_options:
        raise ValueError(f"不支持的服务内容 {item}")
    return item


def normalize_service_quantity(
    offering: ServiceOffering, raw: float | int | None
) -> tuple[float, float]:
    """归一化服务数量，返回 (服务数量, 计费时长小时)。"""
    if offering.quantity_mode == "fixed":
        return 1.0, 1.0
    quantity = float(raw if raw is not None else offering.default_quantity)
    if offering.quantity_mode == "minutes":
        if quantity <= 0 or quantity % 10 != 0:
            raise ValueError("补电时长需为 10 分钟的整数倍")
        return quantity, round(quantity / 60, 2)
    if offering.quantity_mode == "hours":
        if quantity < offering.min_quantity or quantity > offering.max_quantity:
            raise ValueError(
                f"服务时长需在 {offering.min_quantity:g}-{offering.max_quantity:g} 小时之间"
            )
        return quantity, quantity
    return 1.0, 1.0


def _fmt_price(value: float) -> str:
    return f"{value:g}"


def _price_note(item: dict[str, Any], price: float) -> str:
    """展示用价目标签：按分钟计费的品类按 10 分钟展示，其余按目录单位展示。"""
    if item["quantity_mode"] == "minutes":
        return f"{_fmt_price(price * 10)} 元/10 分钟"
    return f"{_fmt_price(price)} 元/{item['unit']}"


def service_catalog(
    config: Any = None, *, visible_only: bool = True
) -> list[dict[str, Any]]:
    """服务目录（含当前生效价目与上架状态）。

    visible_only=True 供用户端渲染：只返回「已上架且展示」的品类；
    False 供后台管理：返回全部品类（含已下架），便于恢复。
    """
    catalog: list[dict[str, Any]] = []
    for item in load_catalog(config):
        if visible_only and not (item["enabled"] and item["visible"]):
            continue
        price = float(item["unit_price"])
        catalog.append(
            {
                "code": item["code"],
                "group": item["group"],
                "name": item["name"],
                "unit": item["unit"],
                "unit_price": price,
                "price_note": _price_note(item, price),
                "description": item["description"],
                "item_label": item["item_label"],
                "item_options": list(item["item_options"]),
                "default_quantity": item["default_quantity"],
                "quantity_options": list(item["quantity_options"]),
                "enabled": item["enabled"],
                "visible": item["visible"],
                "sort": item["sort"],
                # 抢单不再按资质拦截，字段保留供前端展示参考
                "required_credentials": list(item["required_credentials"]),
                "required_credentials_label": "、".join(
                    credential_label(code)
                    for code in item["required_credentials"]
                ),
            }
        )
    return catalog
