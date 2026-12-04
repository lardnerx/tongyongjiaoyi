/** 后台规则配置的中文展示信息：把英文规则键翻译成运营能看懂的说法。 */

export interface RuleMeta {
  label: string;
  hint: string;
}

export const RULE_META: Record<string, RuleMeta> = {
  "escort.cancel.realtime.timeout_seconds": {
    label: "即时单未接单超时",
    hint: "客户下单后多少秒仍无司机接单，系统自动取消订单并重新派单",
  },
  "escort.cancel.realtime.expand_after_seconds": {
    label: "即时单扩大派单范围间隔",
    hint: "无人接单时，每隔多少秒把订单推送给更远一圈的司机",
  },
  "escort.cancel.realtime.after_assign_penalty": {
    label: "即时单司机接单后取消扣分",
    hint: "司机已接单又取消，扣减多少信用分（0 表示不扣）",
  },
  "escort.cancel.service.timeout_seconds": {
    label: "服务单未接单超时",
    hint: "预约/上门类服务单多少秒无人接单后自动取消",
  },
  "escort.cancel.service.expand_after_seconds": {
    label: "服务单扩大派单范围间隔",
    hint: "服务单无人接单时，每隔多少秒扩大推送范围",
  },
  "escort.cancel.service.after_assign_penalty": {
    label: "服务单司机接单后取消扣分",
    hint: "司机接单后取消服务单，扣减多少信用分",
  },
  "escort.cancel.scheduled.penalty_tiers": {
    label: "预约单取消扣分梯度",
    hint: "按距离服务开始时间分档扣分，越晚取消扣得越多",
  },
  "escort.match.realtime.radius_km": {
    label: "即时单派单半径",
    hint: "优先推送给多少公里范围内的司机",
  },
  "escort.pricing.realtime_hourly_rate": {
    label: "实时叫车每小时价格",
    hint: "客户实时叫车时的每小时单价（元），金额 = 单价 × 服务时长",
  },
  "escort.pricing.scheduled_hourly_rate": {
    label: "预约叫车每小时价格",
    hint: "客户预约叫车时的每小时单价（元），金额 = 单价 × 服务时长",
  },
  "escort.pricing.deposit_ratio": {
    label: "定金比例",
    hint: "下单需预付的比例，0.3 表示 30%",
  },
  "escort.pricing.commission_rate": {
    label: "平台抽成比例",
    hint: "平台从订单金额中抽取的比例，0.2 表示 20%",
  },
  "payment.timeout_seconds": {
    label: "支付超时时间",
    hint: "下单后多少秒内未支付，订单自动取消",
  },
  "payment.cleanup_interval": {
    label: "超时订单扫描间隔",
    hint: "系统每隔多少秒检查一次超时未支付的订单",
  },
};

/** 分类中文名。 */
export const CATEGORY_LABELS: Record<string, string> = {
  "escort.cancel": "取消与超时",
  "escort.match": "派单范围",
  "escort.pricing": "价格与抽成",
  "escort.service": "服务目录",
  payment: "支付",
  default: "基础规则",
};

/** 比例类规则：值以小数存储（0.3 = 30%）。 */
export function isRatio(key: string): boolean {
  return key.endsWith("_ratio") || key.endsWith("commission_rate");
}

/** 编辑框的单位说明。 */
export function unitLabel(key: string): string {
  if (key.endsWith("_seconds")) return "数值（单位：秒）";
  if (isRatio(key)) return "比例（填小数，0.3 表示 30%）";
  if (key.endsWith("_km")) return "数值（单位：公里）";
  if (key.endsWith("_penalty")) return "扣减信用分";
  return "数值（单位：元）";
}

/** 把规则值格式化成运营可读的形式（秒转时间、比例转百分比）。 */
export function formatRuleValue(key: string, value: unknown): string {
  if (typeof value === "number") {
    if (key.endsWith("_seconds")) return formatSeconds(value);
    if (isRatio(key)) return `${Math.round(value * 1000) / 10}%`;
    if (key.endsWith("_km")) return `${value} 公里`;
    return String(value);
  }
  if (Array.isArray(value)) {
    if (key.endsWith("_penalty_tiers")) return `${value.length} 档`;
    return `[${value.length} 项]`;
  }
  if (typeof value === "object" && value) {
    const keys = Object.keys(value);
    if (keys.length <= 4) return keys.join("、");
    return `${keys.length} 项`;
  }
  return String(value);
}

/** 秒数转「X 分钟」等易懂表达。 */
export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds} 秒`;
  if (seconds % 3600 === 0) return `${seconds / 3600} 小时`;
  if (seconds % 60 === 0) return `${seconds / 60} 分钟`;
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}
