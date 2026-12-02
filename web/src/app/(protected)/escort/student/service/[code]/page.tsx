"use client";

import { useParams } from "next/navigation";
import { ServiceOrderForm } from "@/components/service-order-form";

/** 动态服务下单页：品类来自后台服务类型目录。 */
export default function ServiceOrderPage() {
  const params = useParams<{ code: string }>();
  const code = Array.isArray(params.code) ? params.code[0] : params.code;
  return <ServiceOrderForm serviceType={String(code)} />;
}
