/** 车型标签。兼容历史值（manual/auto）与新增档位。 */
export const CAR_TYPE_LABELS: Record<string, string> = {
  economy: "经济型",
  professional: "专业型",
  luxury: "豪华型",
  business: "商务型",
  manual: "手动挡",
  auto: "自动挡",
  automatic: "自动挡",
};

/** 将后端车型值转为中文展示。 */
export function formatCarType(carType: string | null | undefined): string {
  if (!carType) return "未填写";
  return CAR_TYPE_LABELS[carType] ?? carType;
}

/** 各车型暂定单价（元/小时），仅用于前端预估价格展示。 */
export const CAR_TYPE_UNIT_PRICES: Record<string, number> = {
  economy: 100,
  professional: 200,
  luxury: 500,
  business: 400,
};

/** 下单可选车型（含单价）。 */
export const CAR_TYPE_OPTIONS = [
  { value: "economy", label: "经济型", price: 100 },
  { value: "professional", label: "专业型", price: 200 },
  { value: "luxury", label: "豪华型", price: 500 },
  { value: "business", label: "商务型", price: 400 },
];

/** 取车型单价；历史车型（manual/auto）无单价返回 0。 */
export function unitPriceOf(carType: string | null | undefined): number {
  if (!carType) return 0;
  return CAR_TYPE_UNIT_PRICES[carType] ?? 0;
}

/** 预估价格 = 车型单价 × 时长；无单价的车型返回 null。 */
export function estimateAmount(
  carType: string | null | undefined,
  durationHours: number
): number | null {
  const unitPrice = unitPriceOf(carType);
  if (!unitPrice || !durationHours) return null;
  return unitPrice * durationHours;
}

/** 预估价格展示文案；无单价时返回「—」。 */
export function formatEstimate(
  carType: string | null | undefined,
  durationHours: number
): string {
  const amount = estimateAmount(carType, durationHours);
  return amount === null ? "—" : `¥${amount.toFixed(2)}`;
}

/** 服务价目项：数量单位可为次/分钟/小时，可按数量累加。 */
export interface ServiceOption {
  value: string;
  label: string;
  unit: string;
  unitPrice: number;
  defaultQuantity: number;
  step: number;
  priceNote: string;
  description: string;
  /** 服务内容可选项（写入 service_item），如水电、保洁项目。 */
  itemOptions?: string[];
  /** 服务内容字段名。 */
  itemLabel?: string;
  /** 数量可选项；为空表示数量固定为 1。 */
  quantityOptions?: number[];
}

/** 应急服务项目：补胎/搭电按次，充电按分钟（30 元/10 分钟）。 */
export const EMERGENCY_SERVICE_OPTIONS: ServiceOption[] = [
  {
    value: "tire",
    label: "补胎",
    unit: "次",
    unitPrice: 50,
    defaultQuantity: 1,
    step: 1,
    priceNote: "50 元/次",
    description: "道路现场补胎、换胎",
  },
  {
    value: "jump_start",
    label: "搭电",
    unit: "次",
    unitPrice: 50,
    defaultQuantity: 1,
    step: 1,
    priceNote: "50 元/次",
    description: "电瓶亏电快速搭电",
  },
  {
    value: "charge",
    label: "充电",
    unit: "分钟",
    unitPrice: 3,
    defaultQuantity: 10,
    step: 10,
    priceNote: "30 元/10 分钟",
    description: "新能源车移动应急充电",
    quantityOptions: [10, 20, 30, 60],
  },
];

/** 上门服务项目：维修/宠物按次，家政按小时（50 元/小时）。 */
export const HOME_SERVICE_OPTIONS: ServiceOption[] = [
  {
    value: "repair",
    label: "及时维修",
    unit: "次",
    unitPrice: 80,
    defaultQuantity: 1,
    step: 1,
    priceNote: "80 元/次",
    description: "水管、电路、门锁等家庭急修",
    itemLabel: "维修项目",
    itemOptions: ["水管维修", "电路维修", "门锁维修", "其他"],
  },
  {
    value: "pet",
    label: "即时宠物",
    unit: "次",
    unitPrice: 60,
    defaultQuantity: 1,
    step: 1,
    priceNote: "60 元/次",
    description: "上门喂养、遛狗、宠物洗护",
    itemLabel: "服务内容",
    itemOptions: ["上门遛狗", "上门喂养", "宠物洗护"],
  },
  {
    value: "housekeeping",
    label: "即时家政",
    unit: "小时",
    unitPrice: 50,
    defaultQuantity: 2,
    step: 1,
    priceNote: "50 元/小时",
    description: "日常保洁、深度清洁、家电清洗",
    itemLabel: "服务内容",
    itemOptions: ["日常保洁", "深度清洁", "家电清洗"],
    quantityOptions: [1, 2, 3, 4],
  },
];

/** 全部服务项目（应急 + 上门）。 */
export const SERVICE_OPTIONS: ServiceOption[] = [
  ...EMERGENCY_SERVICE_OPTIONS,
  ...HOME_SERVICE_OPTIONS,
];

/** 充电时长可选项（分钟）。 */
export const CHARGE_MINUTE_OPTIONS = [10, 20, 30, 60];

/** 服务类型中文名。 */
export const SERVICE_TYPE_NAMES: Record<string, string> = {
  tire: "补胎",
  jump_start: "搭电",
  charge: "充电",
  repair: "及时维修",
  pet: "即时宠物",
  housekeeping: "即时家政",
};

/** 是否为服务单（应急/上门服务）。 */
export function isServiceOrder(
  order: { service_type?: string | null } | null | undefined
): boolean {
  return Boolean(order?.service_type);
}

/** 服务规格文案：补胎 · 1 次 / 充电 · 30 分钟 / 家政 · 日常保洁 · 2 小时。 */
export function formatServiceSpec(order: {
  service_type?: string | null;
  service_name?: string | null;
  service_item?: string | null;
  service_quantity?: number | null;
}): string {
  const type = order.service_type ?? "";
  const name =
    order.service_name || SERVICE_TYPE_NAMES[type] || type || "服务";
  const quantity = order.service_quantity ?? 1;
  const item = order.service_item ? ` · ${order.service_item}` : "";
  if (type === "charge") return `${name} · ${quantity} 分钟`;
  if (type === "housekeeping") return `${name}${item} · ${quantity} 小时`;
  return `${name}${item} · ${quantity} 次`;
}

/** 订单规格：服务单显示服务项目，陪驾单显示车型与时长。 */
export function formatOrderSpec(order: OrderInfo): string {
  if (isServiceOrder(order)) return formatServiceSpec(order);
  return `${formatCarType(order.car_type)} · ${order.duration_hours}小时`;
}

/** 服务单金额：优先后端锁定金额，缺失时按价目表估算。 */
export function serviceAmountOf(order: OrderInfo): number | null {
  if (order.service_amount != null) return order.service_amount;
  const option = SERVICE_OPTIONS.find((item) => item.value === order.service_type);
  if (!option) return null;
  return option.unitPrice * (order.service_quantity ?? option.defaultQuantity);
}

/** 订单金额：服务单按服务价目，陪驾单按车型单价 × 时长。 */
export function orderAmountOf(order: OrderInfo): number | null {
  if (isServiceOrder(order)) return serviceAmountOf(order);
  return estimateAmount(order.car_type, order.duration_hours);
}

/** 订单金额展示文案；无法计算时返回「—」。 */
export function formatOrderAmount(order: OrderInfo): string {
  const amount = orderAmountOf(order);
  return amount === null ? "—" : `¥${amount.toFixed(2)}`;
}

/** 订单状态（后端 TaskStatus 小写字符串）。 */
export type OrderStatus =
  | "draft"
  | "published"
  | "matching"
  | "assigned"
  | "in_progress"
  | "completed"
  | "cancelled";

/** 订单信息。 */
export interface OrderInfo {
  task_id: string;
  order_type: string;
  status: OrderStatus;
  demander_id: string;
  car_type: string;
  origin_address?: string | null;
  duration_hours: number;
  assigned_resource_id: string | null;
  title: string | null;
  scheduled_at?: string | null;
  coach_level_pref?: string | null;
  deal_id?: string | null;
  cancel_penalty?: number;
  created_at?: string;
  check_in_at?: string | null;
  check_out_at?: string | null;
  customer_confirmed_at?: string | null;
  settled_amount?: number | null;
  /** 订单号：年月日时分 + 5 位序号。 */
  order_no?: string | null;
  /** 下单客户姓名（后端解析，缺失时回退展示 demander_id）。 */
  demander_name?: string | null;
  /** 接单司机姓名。 */
  assigned_resource_name?: string | null;
  /** 抢单时间（ISO）。 */
  claimed_at?: string | null;
  /** 该单是否由当前司机抢到（仅接单大厅已抢列表返回）。 */
  claimed_by_me?: boolean;
  /** 上车地点备注（选填）。 */
  remark?: string | null;
  /** 服务类型：tire/jump_start/charge/repair/pet/housekeeping（非服务单为空）。 */
  service_type?: string | null;
  /** 服务名称（补胎/搭电/充电/及时维修/即时宠物/即时家政）。 */
  service_name?: string | null;
  /** 服务内容（如水管维修、深度保洁）。 */
  service_item?: string | null;
  /** 服务数量：补胎/搭电/维修/宠物为次，充电为分钟，家政为小时。 */
  service_quantity?: number | null;
  /** 应急服务金额（后端按规则配置计算）。 */
  service_amount?: number | null;
}

/** 订单号展示：优先使用后端 order_no，历史订单回退 task_id 前 8 位。 */
export function formatOrderNo(
  orderNo: string | null | undefined,
  taskId?: string | null
): string {
  if (orderNo) return orderNo;
  return taskId ? taskId.slice(0, 8) : "—";
}

/** 评价信息。 */
export interface ReviewInfo {
  review_id: string;
  task_id: string;
  reviewer_id: string;
  reviewer_role: "STUDENT" | "COACH";
  evaluatee_id: string;
  ratings: Record<string, number>;
  comment: string;
  created_at: string;
}

/** WS 推送消息。 */
export interface WSMessage {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

/** 预约单下单响应（含 Top3 候选教练）。 */
export interface ScheduledOrderResponse {
  task_id: string;
  order_type: string;
  candidates: string[];
}

/** 选教练响应。 */
export interface SelectCoachResponse {
  deal_id: string;
  task_id: string;
  resource_id: string;
  status: string;
  deposit_amount: number;
}

/** 交易信息。 */
export interface DealInfo {
  deal_id: string;
  task_id: string;
  resource_id: string;
  demander_id: string;
  supplier_id: string;
  status: string;
  final_amount: number | null;
}

/** 支付信息。 */
export interface PaymentInfo {
  payment_id: string;
  deal_id: string;
  user_id: string;
  amount: number;
  payment_type: string;
  status: string;
  trade_no: string | null;
  code_url: string | null;  // 微信支付 Native 二维码 URL
}

/** 教练确认/拒绝响应。 */
export interface DealStatusInfo {
  deal_id: string;
  status: string;
  task_id: string;
}

/** 取消规则配置。 */
export interface CancelRules {
  timeout_seconds: number;
  expand_after_seconds: number;
  penalty_tiers: PenaltyTier[];
}

/** 罚分梯度档位。 */
export interface PenaltyTier {
  hours_before: number;
  penalty: number;
}
