"use client";

import { ServiceOrderForm } from "@/components/service-order-form";

/** 即时家政下单页：日常保洁、深度清洁、家电清洗。 */
export default function HousekeepingOrderPage() {
  return <ServiceOrderForm serviceType="housekeeping" />;
}
