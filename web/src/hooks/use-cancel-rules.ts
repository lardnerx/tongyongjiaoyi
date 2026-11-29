"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type { CancelRules, KindCancelRules, OrderKind } from "@/types/escort";

/** 后端未下发类别配置时的兜底（与插件默认值一致）。 */
const KIND_FALLBACK: Record<string, KindCancelRules> = {
  escort: {
    timeout_seconds: 300,
    expand_after_seconds: 30,
    after_assign_penalty: 0,
  },
  service: {
    timeout_seconds: 600,
    expand_after_seconds: 60,
    after_assign_penalty: 1,
  },
};

/** 获取取消规则（按订单类别区分超时与接单后罚分）。 */
export function useCancelRules() {
  const query = useQuery({
    queryKey: ["cancel-rules"],
    queryFn: () => apiClient.get<CancelRules>("/escort/cancel-rules"),
    staleTime: 5 * 60 * 1000, // 5 分钟缓存
  });

  const calculatePenalty = (
    scheduledAt: Date | string | null,
    now: Date = new Date(),
  ): number => {
    if (!scheduledAt || !query.data) return 0;
    const scheduled = typeof scheduledAt === "string" ? new Date(scheduledAt) : scheduledAt;
    const hoursBefore = (scheduled.getTime() - now.getTime()) / 3600000;
    const tiers = query.data.penalty_tiers ?? [];
    for (const tier of tiers) {
      if (hoursBefore >= tier.hours_before) {
        return tier.penalty;
      }
    }
    return 0;
  };

  /** 取指定订单类别的策略；后端旧版本无 kinds 时回退顶层陪驾字段。 */
  const kindRules = (kind: OrderKind | string = "escort"): KindCancelRules => {
    const perKind = query.data?.kinds?.[kind];
    if (perKind) return perKind;
    const fallback = KIND_FALLBACK[kind] ?? KIND_FALLBACK.escort;
    if (query.data) {
      return {
        timeout_seconds: query.data.timeout_seconds,
        expand_after_seconds: query.data.expand_after_seconds,
        after_assign_penalty: fallback.after_assign_penalty,
      };
    }
    return fallback;
  };

  return {
    ...query,
    calculatePenalty,
    kindRules,
  };
}
