"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AmapPicker } from "@/components/amap-picker";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/lib/auth-store";
import { useServiceCatalog } from "@/hooks/use-service-catalog";
import { cn } from "@/lib/utils";
import type { OrderInfo } from "@/types/escort";

/** 应急服务下单：补胎/搭电按次，充电按 10 分钟计费（价目由后端目录下发）。 */
export default function EmergencyServicePage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { data: catalog, isLoading } = useServiceCatalog();
  const [serviceType, setServiceType] = useState("tire");
  const [selectedQuantity, setSelectedQuantity] = useState<number | null>(null);
  const [location, setLocation] = useState<{
    lat: number;
    lng: number;
    address: string;
  } | null>(null);
  const [remark, setRemark] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const options = (catalog ?? []).filter((item) => item.group === "emergency");
  const option =
    options.find((item) => item.code === serviceType) ?? options[0];
  // 有可选项的品类（充电）允许选数量，其余固定 1 次
  const quantity = option
    ? option.quantity_options.length > 0
      ? selectedQuantity ?? option.default_quantity
      : 1
    : 1;
  const amount = option ? option.unit_price * quantity : 0;

  const handleSubmit = async () => {
    if (!option) return;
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
        duration_hours: option.unit === "分钟" ? quantity / 60 : quantity,
        order_type: "REALTIME",
        service_type: option.code,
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

  if (isLoading || !option) {
    return <div className="p-4">加载中...</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl font-bold">应急服务</h1>

        {/* 服务项目 */}
        <div className="space-y-2">
          <label className="text-sm font-medium">服务项目</label>
          <div className="grid grid-cols-3 gap-2">
            {options.map((item) => {
              const active = item.code === option.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    setServiceType(item.code);
                    setSelectedQuantity(null);
                  }}
                  className={cn(
                    "rounded-xl border p-3 text-center transition",
                    active
                      ? "border-gray-900 bg-gray-900 text-white"
                      : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"
                  )}
                >
                  <span className="block text-base font-medium">{item.name}</span>
                  <span
                    className={cn(
                      "mt-1 block text-xs",
                      active ? "text-gray-200" : "text-gray-500"
                    )}
                  >
                    {item.price_note}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-gray-400">{option.description}</p>
        </div>

        {/* 充电时长（仅按时长计费的品类需要） */}
        {option.quantity_options.length > 0 && (
          <div className="space-y-2">
            <label className="text-sm font-medium">充电时长</label>
            <div className="grid grid-cols-4 gap-2">
              {option.quantity_options.map((minutes) => {
                const active = minutes === quantity;
                return (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => setSelectedQuantity(minutes)}
                    className={cn(
                      "rounded-md border py-2 text-sm transition",
                      active
                        ? "border-gray-900 bg-gray-900 text-white"
                        : "border-gray-300 bg-white text-gray-700"
                    )}
                  >
                    {minutes} {option.unit}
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
            placeholder="如：车辆停在地下车库 B2、请提前电话联系等"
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
          按 {option.price_note} 计费，实际以订单结算为准。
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
