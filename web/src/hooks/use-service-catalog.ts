"use client";

import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

/** 后端服务目录项（名称/价目/可选项均以此为准）。 */
export interface ServiceOfferingInfo {
  code: string;
  /** emergency=应急服务，home=上门服务，vehicle=车辆服务，custom=后台新增。 */
  group: string;
  name: string;
  unit: string;
  unit_price: number;
  price_note: string;
  description: string;
  item_label?: string | null;
  item_options: string[];
  default_quantity: number;
  quantity_options: number[];
  enabled?: boolean;
  visible?: boolean;
  sort?: number;
}

/** 服务目录：后台维护，前端不再硬编码品类与价格。 */
export function useServiceCatalog() {
  return useQuery({
    queryKey: ["service-catalog"],
    queryFn: () => apiClient.get<ServiceOfferingInfo[]>("/escort/services"),
    staleTime: 5 * 60_000,
  });
}
