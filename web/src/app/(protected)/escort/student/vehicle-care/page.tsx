"use client";

import { ServiceOrderForm } from "@/components/service-order-form";

/** 车辆养护下单页：漆面恢复、车面清洁、更换机油、更换滤芯、车机安装。 */
export default function VehicleCareOrderPage() {
  return <ServiceOrderForm serviceType="vehicle_care" />;
}
