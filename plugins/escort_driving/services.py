"""应急/上门服务目录（行业主数据唯一事实源）。

服务品类（补胎、充电、维修、家政等）的名称、单位、价目、可选项目与数量规则
统一在此建模：
- 下单校验、L4 计价、前端下单页渲染都从本目录读取；
- 价目可被规则配置 ``escort.pricing.service_unit_prices`` 覆盖，运营调价无需改代码；
- 前端通过 ``GET /api/v1/escort/services`` 获取目录，避免前后端各存一份价目表。
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ServiceOffering:
    """单个服务品类的定义。"""

    code: str
    group: str  # emergency=应急服务，home=上门服务，vehicle=车辆服务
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
    # 该品类抢单所需的 L2 资质（resource.capabilities / user.metadata.credentials）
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
        name="充电",
        unit="分钟",
        default_price=3.0,
        description="新能源车移动应急充电",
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


def get_offering(code: str) -> ServiceOffering | None:
    """按服务类型取目录项；未知类型返回 None。"""
    return next((item for item in SERVICE_OFFERINGS if item.code == code), None)


def _price_overrides(config: Any) -> dict[str, float]:
    """读取规则配置中的服务价目覆盖值。"""
    if config is None:
        return {}
    raw = config.get("escort.pricing.service_unit_prices", default=None)
    if not isinstance(raw, dict):
        return {}
    overrides: dict[str, float] = {}
    for key, value in raw.items():
        try:
            overrides[str(key)] = float(value)
        except (TypeError, ValueError):
            continue
    return overrides


def service_unit_price(code: str, config: Any = None) -> float:
    """服务单价（元/次、元/分钟或元/小时），规则未配置时用目录默认价。"""
    offering = get_offering(code)
    default = offering.default_price if offering is not None else 0.0
    return _price_overrides(config).get(code, default)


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
            raise ValueError("充电时长需为 10 分钟的整数倍")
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


def _price_note(offering: ServiceOffering, price: float) -> str:
    """展示用价目标签：充电按 10 分钟展示，其余按目录单位展示。"""
    if offering.code == "charge":
        return f"{_fmt_price(price * 10)} 元/10 分钟"
    return f"{_fmt_price(price)} 元/{offering.unit}"


def service_catalog(config: Any = None) -> list[dict[str, Any]]:
    """服务目录（含当前生效价目），供前端下单页渲染与校验。"""
    catalog: list[dict[str, Any]] = []
    for offering in SERVICE_OFFERINGS:
        price = service_unit_price(offering.code, config)
        catalog.append(
            {
                "code": offering.code,
                "group": offering.group,
                "name": offering.name,
                "unit": offering.unit,
                "unit_price": price,
                "price_note": _price_note(offering, price),
                "description": offering.description,
                "item_label": offering.item_label,
                "item_options": list(offering.item_options),
                "default_quantity": offering.default_quantity,
                "quantity_options": list(offering.quantity_options),
                # 抢单所需资质：前端可展示「需道路救援资质」等提示
                "required_credentials": list(offering.required_credentials),
                "required_credentials_label": "、".join(
                    credential_label(code) for code in offering.required_credentials
                ),
            }
        )
    return catalog
