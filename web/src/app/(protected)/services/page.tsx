"use client";

import { useRouter } from "next/navigation";
import Image from "next/image";
import { useAuthStore } from "@/lib/auth-store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ServiceItem {
  key: string;
  name: string;
  description: string;
  href: string | null;
  tone: string;
  icon: React.ReactNode;
  /** 暂时隐藏的品类：保留定义与入口，仅不在列表中展示。 */
  hidden?: boolean;
}

const iconClass = "h-6 w-6";

export default function ServicesPage() {
  const router = useRouter();
  const { user, activeRole, logout } = useAuthStore();

  const escortHref =
    activeRole === "supplier" ? "/escort/coach" : "/escort/student/book-instant";
  // 个人主页：学员个人页已取消，仅教练保留控制台入口
  const homeHref = "/dashboard";

  const services: ServiceItem[] = [
    {
      key: "escort",
      name: "陪驾",
      description: "陪驾叫车或预约叫车，专业司机上门",
      href: escortHref,
      tone: "bg-primary/10 text-primary",
      icon: (
        <svg
          className={iconClass}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M19 17h2l.4-2.6a2 2 0 0 0-1.4-2.3l-1.6-.5-2.1-3.1a2 2 0 0 0-1.7-.9H8.4a2 2 0 0 0-1.7.9L4.6 11.6l-1.6.5a2 2 0 0 0-1.4 2.3L2 17h2" />
          <circle cx="7" cy="17" r="2" />
          <circle cx="17" cy="17" r="2" />
          <path d="M9 17h6" />
        </svg>
      ),
    },
    {
      key: "vehicle-care",
      name: "车辆养护",
      description: "漆面恢复、车面清洁、更换机油与滤芯、车机安装",
      href: "/escort/student/vehicle-care",
      tone: "bg-amber-100 text-amber-700",
      icon: (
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
          <path d="M18 4l.8 2.2L21 7l-2.2.8L18 10l-.8-2.2L15 7l2.2-.8L18 4Z" />
        </svg>
      ),
    },
    {
      key: "vehicle-agency",
      name: "车业代理",
      description: "代理年检、代理违章、代理保险",
      href: "/escort/student/vehicle-agency",
      tone: "bg-indigo-100 text-indigo-700",
      icon: (
        <svg
          className={iconClass}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
          <path d="M14 3v5h5" />
          <path d="M9 13h6M9 17h4" />
          <circle cx="16.5" cy="16.5" r="2.5" />
        </svg>
      ),
    },
    {
      key: "emergency",
      hidden: true,
      name: "应急服务",
      description: "补胎、搭电、充电，就近司机上门",
      href: "/escort/student/emergency",
      tone: "bg-orange-100 text-orange-700",
      icon: (
        <svg
          className={iconClass}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="9" cy="13" r="6" />
          <circle cx="9" cy="13" r="2.2" />
          <path d="M9 7V4M9 22v-3M3 13H1M17 13h-2" />
          <path d="M18 3l-1.5 4h3L18 11" />
        </svg>
      ),
    },
    {
      key: "repair",
      hidden: true,
      name: "及时维修",
      description: "水管、电路、门锁等家庭急修",
      href: "/escort/student/repair",
      tone: "bg-blue-100 text-blue-700",
      icon: (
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
      ),
    },
    {
      key: "pet",
      hidden: true,
      name: "即时宠物",
      description: "上门喂养、遛狗、宠物洗护",
      href: "/escort/student/pet",
      tone: "bg-green-100 text-green-700",
      icon: (
        <svg
          className={iconClass}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <ellipse cx="6" cy="10" rx="2" ry="2.5" />
          <ellipse cx="18" cy="10" rx="2" ry="2.5" />
          <ellipse cx="9.5" cy="5.5" rx="1.8" ry="2.2" />
          <ellipse cx="14.5" cy="5.5" rx="1.8" ry="2.2" />
          <path d="M12 12c-2.5 0-4.5 2-4.5 4a3 3 0 0 0 4.5 2.6A3 3 0 0 0 16.5 16c0-2-2-4-4.5-4Z" />
        </svg>
      ),
    },
    {
      key: "housekeeping",
      hidden: true,
      name: "即时家政",
      description: "日常保洁、深度清洁、家电清洗",
      href: "/escort/student/housekeeping",
      tone: "bg-gray-100 text-gray-700",
      icon: (
        <svg
          className={iconClass}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M15 3l6 6" />
          <path d="M13 5l6 6-1.8 1.8a2 2 0 0 1-2.8 0l-3.2-3.2a2 2 0 0 1 0-2.8L13 5Z" />
          <path d="M12 14l-8 7 1-4 7-8" />
          <path d="M4 21h6" />
        </svg>
      ),
    },
  ];

  // 暂时只开放陪驾与车辆服务；其余品类保留在目录中，仅不展示入口
  const visibleServices = services.filter((service) => !service.hidden);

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
            三类服务 · 就近响应
          </p>
          <h1 className="relative mt-2 text-2xl font-bold">{greeting}</h1>
          <p className="relative mt-1.5 text-sm text-white/80">
            下单即锁价，服务完成后再确认支付
          </p>
          <div className="relative mt-4 flex flex-wrap gap-2 text-[11px]">
            <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1">陪驾</span>
            <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1">车辆养护</span>
            <span className="rounded-full border border-white/25 bg-white/10 px-3 py-1">车业代理</span>
          </div>
        </section>

        {/* 服务列表 */}
        <section className="space-y-3">
          <div className="flex items-end justify-between px-1">
            <h2 className="text-base font-semibold">选择服务</h2>
            <span className="text-[11px] text-gray-400">共 {visibleServices.length} 项</span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {visibleServices.map((service) => {
              const available = service.href !== null;
              const content = (
                <>
                  <div
                    className={cn(
                      "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl",
                      available ? service.tone : "bg-gray-100 text-gray-400"
                    )}
                  >
                    {service.icon}
                  </div>
                  <div className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          "text-[15px] font-semibold",
                          available ? "text-gray-900" : "text-gray-400"
                        )}
                      >
                        {service.name}
                      </span>
                      {!available && <span className="chip">即将上线</span>}
                    </div>
                    <p
                      className={cn(
                        "mt-1 text-xs leading-5",
                        available ? "text-gray-500" : "text-gray-400"
                      )}
                    >
                      {service.description}
                    </p>
                  </div>
                  {available && (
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
                  )}
                </>
              );

              if (!available) {
                return (
                  <div
                    key={service.key}
                    aria-disabled="true"
                    className="surface flex cursor-not-allowed items-start gap-4 p-4 opacity-70"
                  >
                    {content}
                  </div>
                );
              }

              return (
                <button
                  key={service.key}
                  type="button"
                  onClick={() => router.push(service.href as string)}
                  className="surface surface-hover group flex items-start gap-4 p-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {content}
                </button>
              );
            })}
          </div>
        </section>

        {/* 底部入口 */}
        <div className="flex flex-wrap items-center justify-center gap-1 text-xs text-gray-500">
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
      </div>
    </div>
  );
}
