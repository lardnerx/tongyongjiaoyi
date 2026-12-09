"use client";

import { useRouter } from "next/navigation";
import Image from "next/image";
import { useAuthStore } from "@/lib/auth-store";
import { useServiceCatalog } from "@/hooks/use-service-catalog";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const iconClass = "h-6 w-6";

/** 服务卡片通用图标：车辆类用车辆养护图标，其余用工具图标。 */
function ServiceIcon({ group }: { group: string }) {
  if (group === "vehicle" || group === "escort") {
    return (
      <svg
        className={iconClass}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M19 16h1.2a1 1 0 0 0 1-1.2l-.6-3a2 2 0 0 0-1.3-1.6l-1.5-.5-2-3a2 2 0 0 0-1.7-1H8.9a2 2 0 0 0-1.7 1l-2 3-1.5.5a2 2 0 0 0-1.3 1.6l-.6 3A1 1 0 0 0 2.8 16H4" />
        <circle cx="7" cy="16.5" r="1.8" />
        <circle cx="17" cy="16.5" r="1.8" />
        <path d="M9 16.5h6" />
      </svg>
    );
  }
  return (
    <svg
      className={iconClass}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14.7 6.3a4 4 0 0 0 5 5L21 21l-2-.5-9.5-9.5a4 4 0 0 1-5-5L6 4l1.5 1.5" />
      <path d="M4 4l3 3" />
    </svg>
  );
}

const TONES = [
  "bg-amber-100 text-amber-700",
  "bg-indigo-100 text-indigo-700",
  "bg-emerald-100 text-emerald-700",
  "bg-sky-100 text-sky-700",
  "bg-rose-100 text-rose-700",
  "bg-gray-100 text-gray-700",
];

export default function ServicesPage() {
  const router = useRouter();
  const { user, activeRole, logout } = useAuthStore();
  const { data: catalog, isLoading } = useServiceCatalog();

  // 司机端不区分服务类型：所有入口都进接单大厅；客户按品类进入下单页
  const serviceHref = (code: string) => {
    if (activeRole === "supplier") return "/escort/coach";
    if (code === "escort") return "/escort/student/book-instant";
    // 应急车服：补胎/搭电/补电合并在一个下单页内选择
    if (code === "emergency") return "/escort/student/emergency";
    return `/escort/student/service/${code}`;
  };
  // 个人主页：学员个人页已取消，仅教练保留控制台入口
  const homeHref = "/dashboard";

  // 应急类（补胎/搭电/补电）合并为一个「应急车服」入口，进入后再选具体项目
  const emergencyItems = (catalog ?? []).filter(
    (item) => item.group === "emergency"
  );
  const otherItems = (catalog ?? []).filter((item) => item.group !== "emergency");

  // 陪驾为核心业务固定展示；其余服务按后台服务类型目录生成
  const services = [
    {
      code: "escort",
      group: "escort",
      name: "陪驾",
      description: "陪驾叫车或预约叫车，专业司机上门",
      priceNote: "实时 100 · 预约 120 元/小时",
    },
    ...(emergencyItems.length > 0
      ? [
          {
            code: "emergency",
            group: "emergency",
            name: "应急车服",
            description: emergencyItems
              .map((item) => `${item.name} ${item.price_note}`)
              .join("、"),
            priceNote: "即时响应",
          },
        ]
      : []),
    ...otherItems.map((item) => ({
      code: item.code,
      group: item.group,
      name: item.name,
      description: item.description,
      priceNote: item.price_note,
    })),
  ];

  const handleLogout = async () => {
    logout();
    router.push("/login");
  };

  const greeting = user?.name ? `${user.name}，您好` : "您好";

  return (
    <div className="app-shell">
      <div className="app-container-wide">
        {/* 顶部品牌栏 */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Image
              src="/brand/duck-logo.jpg"
              alt="即时百分百"
              width={40}
              height={40}
              className="h-10 w-10 rounded-2xl object-cover shadow-sm"
            />
            <div className="leading-tight">
              <p className="text-sm font-bold">即时百分百</p>
              <p className="text-[11px] text-gray-500">城市即时服务</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full text-gray-600"
            onClick={() => router.push("/profile")}
          >
            我的
          </Button>
        </header>

        {/* 欢迎区 */}
        <section className="brand-gradient relative overflow-hidden rounded-3xl px-6 py-7 text-white shadow-lift">
          <div className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-16 left-10 h-36 w-36 rounded-full bg-emerald-300/20 blur-2xl" />
          <p className="relative text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">
            即时服务 · 就近响应
          </p>
          <h1 className="relative mt-2 text-2xl font-bold">{greeting}</h1>
          <p className="relative mt-1.5 text-sm text-white/80">
            下单即锁价，服务完成后再确认支付
          </p>
          <div className="relative mt-4 flex flex-wrap gap-2 text-[11px]">
            {services.slice(0, 4).map((service) => (
              <span
                key={service.code}
                className="rounded-full border border-white/25 bg-white/10 px-3 py-1"
              >
                {service.name}
              </span>
            ))}
          </div>
        </section>

        {/* 服务列表 */}
        <section className="space-y-3">
          <div className="flex items-end justify-between px-1">
            <h2 className="text-base font-semibold">选择服务</h2>
            <span className="text-[11px] text-gray-400">
              共 {services.length} 项
            </span>
          </div>

          {isLoading && (
            <div className="surface px-4 py-6 text-center text-sm text-gray-400">
              加载中...
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {services.map((service, index) => (
              <button
                key={service.code}
                type="button"
                onClick={() => router.push(serviceHref(service.code))}
                className="surface surface-hover group flex items-start gap-4 p-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <div
                  className={cn(
                    "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl",
                    TONES[index % TONES.length]
                  )}
                >
                  <ServiceIcon group={service.group} />
                </div>
                <div className="min-w-0 flex-1 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-semibold text-gray-900">
                      {service.name}
                    </span>
                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                      {service.priceNote}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-gray-500">
                    {service.description}
                  </p>
                </div>
                <svg
                  className="mt-1 h-4 w-4 shrink-0 text-gray-300 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-primary"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            ))}
          </div>
        </section>

        {/* 底部入口 */}
        <div className="flex flex-wrap items-center justify-center gap-1 text-xs text-gray-500">
          {user?.roles?.includes("admin") && (
            <Button
              variant="link"
              size="sm"
              className="text-xs font-medium text-primary"
              onClick={() => router.push("/dashboard")}
            >
              后台管理
            </Button>
          )}
          {activeRole === "supplier" && (
            <Button variant="link" size="sm" className="text-xs text-gray-600" onClick={() => router.push(homeHref)}>
              个人主页
            </Button>
          )}
          <Button variant="link" size="sm" className="text-xs text-gray-600" onClick={() => router.push("/profile")}>
            个人中心
          </Button>
          <span className="text-gray-300">·</span>
          <Button variant="link" size="sm" className="text-xs text-gray-500" onClick={handleLogout}>
            退出登录
          </Button>
        </div>

        {/* 合规信息：协议入口、联系方式与 ICP 备案号（与登录页一致） */}
        <SiteFooter />
      </div>
    </div>
  );
}
