"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AmapPicker } from "@/components/amap-picker";
import { EscortOrderFields } from "@/components/escort-order-fields";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { useAuthStore } from "@/lib/auth-store";
import type { OrderInfo } from "@/types/escort";

export default function BookInstantPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [location, setLocation] = useState<{ lat: number; lng: number; address: string } | null>(null);
  const [carType, setCarType] = useState("economy");
  const [duration, setDuration] = useState(2);
  const [remark, setRemark] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    if (!location) {
      setError("请在地图上选择上车地点");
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
        car_type: carType,
        required_skills: ["coach_license"],
        duration_hours: duration,
        order_type: "REALTIME",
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
        <h1 className="text-2xl font-bold">陪驾叫车</h1>

        {/* 叫车方式：默认陪驾叫车，可切换为预约叫车 */}
        <div className="space-y-2">
          <label className="text-sm font-medium">叫车方式</label>
          <select
            className="w-full rounded-md border border-gray-300 bg-white p-2"
            value="REALTIME"
            onChange={(e) => {
              if (e.target.value === "SCHEDULED") {
                router.push("/escort/student/book-scheduled");
              }
            }}
          >
            <option value="REALTIME">实时叫车</option>
            <option value="SCHEDULED">预约叫车</option>
          </select>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">选择上车地点</label>
          <AmapPicker onChange={setLocation} />
        </div>

        {/* 备注：上车地点补充说明 */}
        <div className="space-y-2">
          <label className="text-sm font-medium">备注（选填）</label>
          <textarea
            className="w-full rounded-md border border-gray-300 bg-white p-2 text-sm"
            rows={2}
            maxLength={100}
            placeholder="如：请提前电话联系、携带儿童座椅等"
            value={remark}
            onChange={(e) => setRemark(e.target.value)}
          />
        </div>

        <EscortOrderFields
          carType={carType}
          onCarTypeChange={setCarType}
          duration={duration}
          onDurationChange={setDuration}
        />

        {error && <p className="text-sm text-red-500">{error}</p>}

        <Button className="w-full" onClick={handleSubmit} disabled={submitting}>
          {submitting ? "下单中..." : "立即叫车"}
        </Button>

        <Button variant="ghost" className="w-full" onClick={() => router.push("/services")}>
          返回
        </Button>
      </div>
    </div>
  );
}
