/** 陪驾计价方式：实时叫车 100 元/小时，预约叫车 120 元/小时。 */
export const ORDER_TYPE_UNIT_PRICES: Record<string, number> = {
  REALTIME: 100,
  SCHEDULED: 120,
};

/** 计价方式中文名。 */
export function orderTypeLabel(orderType: string | null | undefined): string {
  return orderType === "SCHEDULED" ? "预约叫车" : "实时叫车";
}

/** 取计价方式单价（元/小时）；未知类型回退实时价。 */
export function unitPriceOfOrderType(orderType: string | null | undefined): number {
  if (orderType && ORDER_TYPE_UNIT_PRICES[orderType]) {
    return ORDER_TYPE_UNIT_PRICES[orderType];
  }
  return ORDER_TYPE_UNIT_PRICES.REALTIME;
}

/** 预估价格 = 计价方式单价 × 时长（小时）。 */
export function estimateEscortAmount(
  orderType: string | null | undefined,
  durationHours: number
): number | null {
  const unitPrice = unitPriceOfOrderType(orderType);
  if (!unitPrice || !durationHours) return null;
  return unitPrice * durationHours;
}

/**
 * 服务目录（名称/价目/可选项）由后端 GET /escort/services 下发，
 * 前端不再维护价目常量，避免与结算金额不一致。
 */

/** 是否为服务单（应急/上门/车辆服务）。 */
export function isServiceOrder(
  order: { service_type?: string | null } | null | undefined
): boolean {
  return Boolean(order?.service_type);
}

/** 服务数量单位（纯展示）：次/分钟/小时。 */
export function serviceUnitOf(order: {
  service_type?: string | null;
}): string {
  if (order.service_type === "charge") return "分钟";
  if (order.service_type === "housekeeping") return "小时";
  return "次";
}

/** 服务规格文案：补胎 · 1 次 / 补电 · 30 分钟 / 车辆养护 · 更换机油 · 1 次。 */
export function formatServiceSpec(order: {
  service_type?: string | null;
  service_name?: string | null;
  service_item?: string | null;
  service_quantity?: number | null;
}): string {
  const name = order.service_name || order.service_type || "服务";
  const quantity = order.service_quantity ?? 1;
  const item = order.service_item ? ` · ${order.service_item}` : "";
  return `${name}${item} · ${quantity} ${serviceUnitOf(order)}`;
}

/** 订单类型名称：陪驾单显示「陪驾」，服务单显示具体服务名（补胎/车辆养护等）。 */
export function orderTypeName(order: OrderInfo): string {
  if (isServiceOrder(order)) return order.service_name || "服务";
  return "陪驾";
}

/** 订单明细（不含类型名）：陪驾显示实时/预约与时长，服务单显示项目与数量。 */
export function formatOrderDetail(order: OrderInfo): string {
  if (isServiceOrder(order)) {
    const item = order.service_item ? `${order.service_item} · ` : "";
    return `${item}${order.service_quantity ?? 1} ${serviceUnitOf(order)}`;
  }
  return `${orderTypeLabel(order.order_type)} · ${order.duration_hours} 小时`;
}

/** 订单规格：服务单显示服务项目，陪驾单显示计价方式与时长。 */
export function formatOrderSpec(order: OrderInfo): string {
  if (isServiceOrder(order)) return formatServiceSpec(order);
  return `${orderTypeLabel(order.order_type)} · ${order.duration_hours}小时`;
}

/** 服务单金额：使用后端下单时锁定的金额（缺失时返回 null）。 */
export function serviceAmountOf(order: OrderInfo): number | null {
  return order.service_amount ?? null;
}

/** 订单金额：服务单按服务价目，陪驾单按实时/预约单价 × 时长。 */
export function orderAmountOf(order: OrderInfo): number | null {
  if (isServiceOrder(order)) return serviceAmountOf(order);
  return estimateEscortAmount(order.order_type, order.duration_hours);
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
  | "arrived"
  | "in_progress"
  | "completed"
  | "cancelled";

/** 订单类别：escort=陪驾，service=上门/应急服务。 */
export type OrderKind = "escort" | "service";

/** 订单信息。 */
export interface OrderInfo {
  task_id: string;
  order_type: string;
  /** 订单类别：陪驾 escort / 上门服务 service。 */
  order_kind?: OrderKind | string | null;
  status: OrderStatus;
  demander_id: string;
  car_type: string;
  origin_address?: string | null;
  /** 上车点纬度（司机导航用）。 */
  origin_lat?: number | null;
  /** 上车点经度（司机导航用）。 */
  origin_lng?: number | null;
  duration_hours: number;
  assigned_resource_id: string | null;
  title: string | null;
  scheduled_at?: string | null;
  coach_level_pref?: string | null;
  deal_id?: string | null;
  cancel_penalty?: number;
  created_at?: string;
  /** 司机到达指定地点的时间（ISO）。 */
  arrived_at?: string | null;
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
  /** 客户手机号（抢单后才返回，司机可拨打）。 */
  demander_phone?: string | null;
  /** 司机手机号（抢单后才返回，客户可拨打）。 */
  assigned_resource_phone?: string | null;
  /** 抢单时间（ISO）。 */
  claimed_at?: string | null;
  /** 该单是否由当前司机抢到（仅接单大厅已抢列表返回）。 */
  claimed_by_me?: boolean;
  /** 上车地点备注（选填）。 */
  remark?: string | null;
  /** 服务类型：tire/jump_start/charge/repair/pet/housekeeping（非服务单为空）。 */
  service_type?: string | null;
  /** 服务名称（补胎/搭电/补电/及时维修/即时宠物/即时家政）。 */
  service_name?: string | null;
  /** 服务内容（如水管维修、深度保洁）。 */
  service_item?: string | null;
  /** 服务数量：补胎/搭电/维修/宠物为次，补电为分钟，家政为小时。 */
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

/** 单一订单类别的超时与取消策略。 */
export interface KindCancelRules {
  timeout_seconds: number;
  expand_after_seconds: number;
  /** 司机接单后取消扣除的信用分。 */
  after_assign_penalty: number;
}

/** 取消规则配置。 */
export interface CancelRules {
  timeout_seconds: number;
  expand_after_seconds: number;
  penalty_tiers: PenaltyTier[];
  /** 按订单类别区分配置（escort/service）；旧后端未下发时回退顶层字段。 */
  kinds?: Record<string, KindCancelRules>;
}

/** 罚分梯度档位。 */
export interface PenaltyTier {
  hours_before: number;
  penalty: number;
}
