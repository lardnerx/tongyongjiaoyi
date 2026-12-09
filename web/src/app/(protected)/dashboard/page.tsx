"use client";

import { useAuthStore } from "@/lib/auth-store";
import { apiClient } from "@/lib/api-client";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useState } from "react";
import type { TokenResponse } from "@/types/api";

interface EntryItem {
  key: string;
  title: string;
  description: string;
  href: string;
  tone: string;
  icon: React.ReactNode;
}

const entryIconClass = "h-5 w-5";

export default function DashboardPage() {
  const router = useRouter();
  const { user, activeRole, setActiveRole, setTokens, logout } = useAuthStore();
  const [switching, setSwitching] = useState(false);

  const handleSwitchRole = async (role: string) => {
    if (role === activeRole) return;
    setSwitching(true);
    try {
      const tokens = await apiClient.post<TokenResponse>("/auth/switch-role", { role });
      setTokens(tokens.access_token, tokens.refresh_token);
      setActiveRole(role);
      router.refresh();
    } catch {
      // 切换失败，保持原角色
    } finally {
      setSwitching(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiClient.post("/auth/logout", null);
    } catch {
      // 忽略
    }
    logout();
    router.push("/login");
  };

  const canBeDemander = user?.roles?.includes("demander");
  const canBeCoach = user?.roles?.includes("supplier");

  const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1";
  const avatarFullUrl = user?.avatar_url
    ? `${API_BASE_URL.replace("/api/v1", "")}${user.avatar_url}`
    : null;

  const roleLabel =
    activeRole === "supplier"
      ? "司机"
      : activeRole === "demander"
        ? "客户（会员）"
        : activeRole === "admin"
          ? "管理员"
          : "未设置";

  const demanderEntries: EntryItem[] = [
    {
      key: "book-instant",
      title: "陪驾叫车",
      description: "实时下单，就近接单",
      href: "/escort/student/book-instant",
      tone: "bg-primary/10 text-primary",
      icon: (
        <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M19 17h2l.4-2.6a2 2 0 0 0-1.4-2.3l-1.6-.5-2.1-3.1a2 2 0 0 0-1.7-.9H8.4a2 2 0 0 0-1.7.9L4.6 11.6l-1.6.5a2 2 0 0 0-1.4 2.3L2 17h2" />
          <circle cx="7" cy="17" r="2" />
          <circle cx="17" cy="17" r="2" />
          <path d="M9 17h6" />
        </svg>
      ),
    },
    {
      key: "book-scheduled",
      title: "预约叫车",
      description: "提前约好教练与时间",
      href: "/escort/student/book-scheduled",
      tone: "bg-blue-100 text-blue-700",
      icon: (
        <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M8 3v4M16 3v4M3 10h18" />
          <path d="M8 14h3M8 17h6" />
        </svg>
      ),
    },
    {
      key: "orders",
      title: "我的订单",
      description: "查看进度、支付与评价",
      href: "/escort/student/orders",
      tone: "bg-orange-100 text-orange-700",
      icon: (
        <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
          <rect x="9" y="3" width="6" height="4" rx="1" />
          <path d="M9 12h6M9 16h6" />
        </svg>
      ),
    },
  ];

  const coachEntries: EntryItem[] = [
    {
      key: "hall",
      title: "接单大厅",
      description: "查看附近订单并抢单",
      href: "/escort/coach",
      tone: "bg-primary/10 text-primary",
      icon: (
        <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.4 2.6 3.6 5.6 3.6 9S14.4 18.4 12 21c-2.4-2.6-3.6-5.6-3.6-9S9.6 5.6 12 3Z" />
        </svg>
      ),
    },
    {
      key: "coach-orders",
      title: "我的订单",
      description: "履约中的服务与结算",
      href: "/escort/coach/orders",
      tone: "bg-green-100 text-green-700",
      icon: (
        <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 7h16M4 12h10M4 17h7" />
          <circle cx="18" cy="15" r="3" />
          <path d="M18 13.5v3" />
        </svg>
      ),
    },
    {
      key: "income",
      title: "收入清单",
      description: "逐单查看收入与分成",
      href: "/escort/coach/income",
      tone: "bg-orange-100 text-orange-700",
      icon: (
        <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="6" width="18" height="13" rx="2.5" />
          <path d="M3 10h18M16 14h2" />
        </svg>
      ),
    },
  ];

  const entries: EntryItem[] = [
    ...(activeRole === "demander" ? demanderEntries : []),
    ...(activeRole === "supplier" ? coachEntries : []),
    ...(user?.roles?.includes("admin")
      ? [
          {
            key: "admin-orders",
            title: "订单管理",
            description: "全部订单、筛选与强制取消",
            href: "/admin/orders",
            tone: "bg-amber-100 text-amber-700",
            icon: (
              <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                <rect x="9" y="3" width="6" height="4" rx="1" />
                <path d="M9 12h6M9 16h4" />
              </svg>
            ),
          },
          {
            key: "admin-users",
            title: "用户管理",
            description: "账号状态与密码管理",
            href: "/admin/users",
            tone: "bg-sky-100 text-sky-700",
            icon: (
              <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="9" cy="8" r="3.2" />
                <path d="M3 20c0-3 3-5 6-5s6 2 6 5" />
                <circle cx="17" cy="9" r="2.2" />
                <path d="M15.5 15.2c2.8.2 5 2.1 5 4.8" />
              </svg>
            ),
          },
          {
            key: "admin-account",
            title: "管理员账号",
            description: "修改登录手机号与密码",
            href: "/admin/account",
            tone: "bg-rose-100 text-rose-700",
            icon: (
              <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <rect x="4" y="4" width="16" height="16" rx="3" />
                <circle cx="12" cy="10" r="2.4" />
                <path d="M7.5 18c.6-2.2 2.3-3.4 4.5-3.4s3.9 1.2 4.5 3.4" />
              </svg>
            ),
          },
          {
            key: "admin-services",
            title: "服务类型管理",
            description: "服务项目、价格与上下架",
            href: "/admin/services",
            tone: "bg-primary/10 text-primary",
            icon: (
              <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.7 6.3a4 4 0 0 0 5 5L21 21l-2-.5-9.5-9.5a4 4 0 0 1-5-5L6 4l1.5 1.5" />
                <path d="M4 4l3 3" />
              </svg>
            ),
          },
          {
            key: "admin",
            title: "业务规则",
            description: "派单、取消、计价与支付参数",
            href: "/admin/rules",
            tone: "bg-gray-100 text-gray-700",
            icon: (
              <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 6h16M4 12h10M4 18h7" />
                <circle cx="18" cy="16" r="3" />
                <path d="M18 13v-3" />
              </svg>
            ),
          },
        ]
      : []),
    {
      key: "friends",
      title: "我的好友",
      description: "联系熟悉的司机与客户",
      href: "/friends",
      tone: "bg-blue-100 text-blue-700",
      icon: (
        <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3 20c0-3 3-5 6-5s6 2 6 5" />
          <circle cx="17" cy="9" r="2.2" />
          <path d="M15.5 15.2c2.8.2 5 2.1 5 4.8" />
        </svg>
      ),
    },
    {
      key: "profile",
      title: "个人中心",
      description: "头像、账号与设置",
      href: "/profile",
      tone: "bg-gray-100 text-gray-700",
      icon: (
        <svg className={entryIconClass} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20c0-3.2 3.1-5.5 7-5.5s7 2.3 7 5.5" />
        </svg>
      ),
    },
  ];

  return (
    <div className="app-shell">
      <div className="app-container">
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
              <p className="text-[11px] text-gray-500">个人工作台</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" className="rounded-full text-gray-600" onClick={() => router.push("/services")}>
            服务首页
          </Button>
        </header>

        {/* 账号概览 */}
        <section className="brand-gradient relative overflow-hidden rounded-3xl p-6 text-white shadow-lift">
          <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
          <div className="relative flex items-center gap-4">
            <div className="h-16 w-16 overflow-hidden rounded-2xl border border-white/30 bg-white/15">
              {avatarFullUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarFullUrl} alt="用户头像" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-white/80">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-xl font-bold">{user?.name || "用户"}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-full bg-white/15 px-2.5 py-1 font-medium">{roleLabel}</span>
                <span className="truncate text-white/65">ID {user?.user_id ?? "-"}</span>
              </div>
            </div>
          </div>
          <p className="relative mt-4 text-xs text-white/70">
            {activeRole === "supplier"
              ? "保持在线，接单大厅会实时推送附近订单"
              : "陪驾与车辆服务，就近响应；下单即锁价"}
          </p>
        </section>

        {/* 角色切换 */}
        {(canBeDemander || canBeCoach) && (
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-border/70 bg-card p-1 shadow-card">
            {canBeDemander && (
              <button
                type="button"
                disabled={switching}
                onClick={() => handleSwitchRole("demander")}
                className={cn(
                  "rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                  activeRole === "demander"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-gray-500 hover:bg-accent hover:text-accent-foreground"
                )}
              >
                客户（会员）
              </button>
            )}
            {canBeCoach && (
              <button
                type="button"
                disabled={switching}
                onClick={() => handleSwitchRole("supplier")}
                className={cn(
                  "rounded-xl px-3 py-2.5 text-sm font-semibold transition",
                  activeRole === "supplier"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-gray-500 hover:bg-accent hover:text-accent-foreground"
                )}
              >
                司机
              </button>
            )}
          </div>
        )}

        {/* 常用功能 */}
        <section className="space-y-3">
          <div className="flex items-end justify-between px-1">
            <h2 className="text-base font-semibold">常用功能</h2>
            <span className="text-[11px] text-gray-400">快捷入口</span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {entries.map((entry) => (
              <button
                key={entry.key}
                type="button"
                onClick={() => router.push(entry.href)}
                className="surface surface-hover flex flex-col items-start gap-3 p-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl", entry.tone)}>
                  {entry.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-gray-900">{entry.title}</span>
                  <span className="mt-0.5 block text-[11px] leading-5 text-gray-500">
                    {entry.description}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <Button
          variant="ghost"
          className="w-full rounded-xl text-red-500 hover:bg-red-50 hover:text-red-600"
          onClick={handleLogout}
        >
          退出登录
        </Button>

        {/* 合规信息：协议入口、联系方式与 ICP 备案号（与登录页一致） */}
        <SiteFooter />
      </div>
    </div>
  );
}
