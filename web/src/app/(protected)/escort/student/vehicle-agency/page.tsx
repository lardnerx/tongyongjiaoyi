"use client";

import { ServiceOrderForm } from "@/components/service-order-form";

/** 车业代理下单页：代理年检、代理违章、代理保险。 */
export default function VehicleAgencyOrderPage() {
  return <ServiceOrderForm serviceType="vehicle_agency" />;
}
