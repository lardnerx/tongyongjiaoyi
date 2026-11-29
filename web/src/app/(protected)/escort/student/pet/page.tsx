"use client";

import { ServiceOrderForm } from "@/components/service-order-form";

/** 即时宠物下单页：上门遛狗、喂养、宠物洗护。 */
export default function PetOrderPage() {
  return <ServiceOrderForm serviceType="pet" />;
}
