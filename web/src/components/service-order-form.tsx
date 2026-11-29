"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AmapPicker } from "@/components/amap-picker";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/lib/auth-store";
import { cn } from "@/lib/utils";
import type { OrderInfo } from "@/types/escort";
import { SERVICE_OPTIONS } from "@/types/escort";

interface ServiceOrderFormProps {
  /** 服务类型：repair / pet / housekeeping。 */
  serviceType: string;
}

/**
 * 上门服务下单页（及时维修/即时宠物/即时家政共用）。
 * 交互与陪驾、应急服务一致：选服务内容 → 选地点 → 备注 → 确认金额下单。
 */
export function ServiceOrderForm({ serviceType }: ServiceOrderFormProps) {
  const router = useRouter();
  const { user } = useAuthStore();
  const option =
    SERVICE_OPTIONS.find((item) => item.value === serviceType) ??
    SERVICE_OPTIONS[0];
  const [item, setItem] = useState(option.itemOptions?.[0] ?? "");
  const [quantity, setQuantity] = useState(option.defaultQuantity);
  const [location, setLocation] = useState<{
    lat: number;
    lng: number;
    address: string;
  } | null>(null);
  const [remark, setRemark] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const amount = option.unitPrice * quantity;

  const handleSubmit = async () => {
    if (!location) {
      setError("请在地图上选择服务地点");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const order = await apiClient.post<OrderInfo>("/escort/orders", {
        demander_id: user?.user_id,
        domain_tag: "escort",
        origin_lat: location.lat,
        origin_lng: location.lng,
        origin_address: location.address,
        car_type: "",
        required_skills: [],
        duration_hours: option.unit === "小时" ? quantity : 1,
        order_type: "REALTIME",
        service_type: option.value,
        service_item: item || undefined,
        service_quantity: quantity,
        remark: remark.trim() || undefined,
      });
      router.push(`/escort/student/orders/${order.task_id}`);
    } catch (e: any) {
      setError(e.message || "下单失败");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl font-bold">{option.label}</h1>
        <p className="text-xs text-gray-400">
          {option.description} · {option.priceNote}
        </p>

        {/* 服务内容 */}
        {option.itemOptions && option.itemOptions.length > 0 && (
          <div className="space-y-2">
            <label className="text-sm font-medium">
              {option.itemLabel ?? "服务内容"}
            </label>
            <div className="grid grid-cols-2 gap-2">
              {option.itemOptions.map((value) => {
                const active = value === item;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setItem(value)}
                    className={cn(
                      "rounded-md border py-2 text-sm transition",
                      active
                        ? "border-gray-900 bg-gray-900 text-white"
                        : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
                    )}
                  >
                    {value}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 服务时长（按小时计费的项目） */}
        {option.quantityOptions && option.quantityOptions.length > 0 && (
          <div className="space-y-2">
            <label className="text-sm font-medium">
              服务时长（{option.unit}）
            </label>
            <div className="grid grid-cols-4 gap-2">
              {option.quantityOptions.map((value) => {
                const active = value === quantity;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setQuantity(value)}
                    className={cn(
                      "rounded-md border py-2 text-sm transition",
                      active
                        ? "border-gray-900 bg-gray-900 text-white"
                        : "border-gray-300 bg-white text-gray-700"
                    )}
                  >
                    {value} {option.unit}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 服务地点 */}
        <div className="space-y-2">
          <label className="text-sm font-medium">服务地点</label>
          <AmapPicker onChange={setLocation} />
        </div>

        {/* 备注 */}
        <div className="space-y-2">
          <label className="text-sm font-medium">备注（选填）</label>
          <textarea
            className="w-full rounded-md border border-gray-300 bg-white p-2 text-sm"
            rows={2}
            maxLength={100}
            placeholder="如：门牌号、联系电话、宠物注意事项等"
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
          />
        </div>

        {/* 费用合计 */}
        <div className="flex items-center justify-between rounded-md bg-gray-100 px-3 py-2">
          <span className="text-sm text-gray-500">合计</span>
          <span className="text-lg font-semibold text-gray-900">
            ¥{amount.toFixed(2)}
          </span>
        </div>
        <p className="text-xs text-gray-400">
          按 {option.priceNote} 计费，实际以订单结算为准。
        </p>

        {error && <p className="text-sm text-red-500">{error}</p>}

        <Button className="w-full" onClick={handleSubmit} disabled={submitting}>
          {submitting ? "下单中..." : "立即下单"}
        </Button>

        <Button
          variant="ghost"
          className="w-full"
          onClick={() => router.push("/services")}
        >
          返回
        </Button>
      </div>
    </div>
  );
}
