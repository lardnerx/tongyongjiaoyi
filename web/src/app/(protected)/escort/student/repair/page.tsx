"use client";

import { ServiceOrderForm } from "@/components/service-order-form";

/** 及时维修下单页：水管、电路、门锁等家庭急修。 */
export default function RepairOrderPage() {
  return <ServiceOrderForm serviceType="repair" />;
}
