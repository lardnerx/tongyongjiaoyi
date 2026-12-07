"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import { apiClient } from "@/lib/api-client";
import AvatarUpload from "@/components/avatar-upload";
import CoachBusinessPreferences from "@/components/coach-business-preferences";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const ROLE_LABELS: Record<string, string> = {
  demander: "客户（会员）",
  supplier: "司机",
  admin: "管理员",
};

export default function ProfilePage() {
  const router = useRouter();
  const { user, activeRole, logout, setUser } = useAuthStore();
  // 管理员返回工作台，客户返回服务列表，司机返回控制台
  const isAdmin = !!user?.roles?.includes("admin");
  const homeHref = isAdmin
    ? "/dashboard"
    : activeRole === "supplier"
      ? "/dashboard"
      : "/services";

  // 司机余额：已确认支付订单的结算金额合计
  const { data: balanceData } = useQuery({
    queryKey: ["coach-balance", user?.user_id],
    queryFn: () =>
      apiClient.get<{ balance: number; order_count: number }>(
        "/escort/orders/balance"
      ),
    enabled: activeRole === "supplier" && !!user?.user_id,
    staleTime: 0,
  });

  // 昵称编辑：订单详情等处展示的是这里保存的名称
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState("");

  const handleSaveName = async () => {
    const name = nameDraft.trim();
    if (!name) {
      setNameError("昵称不能为空");
      return;
    }
    setSavingName(true);
    setNameError("");
    try {
      type T = import("@/types/api").UserInfo;
      const userInfo = await apiClient.put<T>("/auth/me", { name });
      if (userInfo) setUser(userInfo);
      setEditingName(false);
    } catch (error) {
      setNameError(error instanceof Error ? error.message : "保存失败，请重试");
    } finally {
      setSavingName(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiClient.post("/auth/logout", null);
    } catch {
      // ignore
    }
    logout();
    router.push("/login");
  };

  const handleAvatarSuccess = async () => {
    // 重新获取用户信息以更新头像 URL
    try {
      type T = import("@/types/api").UserInfo;
      const userInfo = await apiClient.get<T>("/auth/me");
      if (userInfo) {
        setUser(userInfo);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="app-shell">
      <div className="mx-auto w-full max-w-lg space-y-6">
        {/* 页面标题 */}
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10 rounded-full"
            onClick={() => router.push(homeHref)}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 12H5" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </Button>
          <div>
            <p className="eyebrow">账号与设置</p>
            <h1 className="mt-0.5 text-2xl font-bold">个人中心</h1>
          </div>
        </div>

        {/* 头像卡片 */}
        <Card className="overflow-hidden bg-gradient-to-b from-primary/5 to-card">
          <CardContent className="flex flex-col items-center py-7">
            <AvatarUpload
              currentAvatarUrl={user?.avatar_url || null}
              onSuccess={handleAvatarSuccess}
            />
            <h2 className="mt-3 text-xl font-semibold">{user?.name || "用户"}</h2>
            <p className="mt-1 text-sm text-gray-500">
              {user?.active_role
                ? ROLE_LABELS[user.active_role] || user.active_role
                : "未设置角色"}
            </p>
          </CardContent>
        </Card>

        {/* 司机余额卡片（点击进入收入清单） */}
        {activeRole === "supplier" && (
          <Card
            className="cursor-pointer transition hover:shadow-md"
            role="button"
            tabIndex={0}
            onClick={() => router.push("/escort/coach/income")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                router.push("/escort/coach/income");
              }
            }}
          >
            <CardContent className="py-5">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-sm text-gray-500">收入余额</p>
                  <p className="mt-1 text-3xl font-bold">
                    ¥{(balanceData?.balance ?? 0).toFixed(2)}
                  </p>
                </div>
                <div className="flex items-center gap-1 text-xs text-gray-400">
                  <span>已结算 {balanceData?.order_count ?? 0} 单</span>
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* 司机业务选择：决定抢单大厅展示哪些服务项目 */}
        {activeRole === "supplier" && <CoachBusinessPreferences />}

        {/* 个人信息卡片 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">个人信息</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between border-b pb-2">
              <span className="text-gray-500">用户 ID</span>
              <span className="font-mono text-sm">{user?.user_id}</span>
            </div>
            <div className="flex items-center justify-between gap-3 border-b pb-2">
              <span className="shrink-0 text-gray-500">昵称</span>
              {editingName ? (
                <div className="flex flex-1 items-center justify-end gap-2">
                  <Input
                    aria-label="昵称"
                    value={nameDraft}
                    maxLength={40}
                    autoFocus
                    onChange={(e) => setNameDraft(e.target.value)}
                    className="h-9 min-w-0 flex-1"
                  />
                  <Button
                    size="sm"
                    onClick={handleSaveName}
                    disabled={savingName}
                  >
                    {savingName ? "保存中" : "保存"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={savingName}
                    onClick={() => {
                      setEditingName(false);
                      setNameError("");
                    }}
                  >
                    取消
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <span>{user?.name || "未设置"}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setNameDraft(user?.name || "");
                      setNameError("");
                      setEditingName(true);
                    }}
                  >
                    修改
                  </Button>
                </div>
              )}
            </div>
            {nameError && <p className="text-xs text-red-500">{nameError}</p>}
            <div className="flex justify-between border-b pb-2">
              <span className="text-gray-500">角色</span>
              <div className="flex gap-1">
                {user?.roles?.map((role) => (
                  <span
                    key={role}
                    className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-600"
                  >
                    {ROLE_LABELS[role] || role}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">当前角色</span>
              <span>{user?.active_role ? ROLE_LABELS[user.active_role] || user.active_role : "未设置"}</span>
            </div>
          </CardContent>
        </Card>

        {/* 我的服务：订单与好友入口 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">我的服务</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() =>
                router.push(
                  activeRole === "supplier"
                    ? "/escort/coach/orders"
                    : "/escort/student/orders"
                )
              }
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mr-2"
              >
                <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
                <rect x="9" y="3" width="6" height="4" rx="1" />
                <path d="M9 12h6M9 16h6" />
              </svg>
              我的订单
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() => router.push("/friends")}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mr-2"
              >
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
              我的好友
            </Button>
          </CardContent>
        </Card>

        {/* 快捷操作卡片 */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">快捷操作</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {isAdmin && (
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => router.push("/dashboard")}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="mr-2"
                >
                  <rect x="3" y="3" width="7" height="9" rx="1" />
                  <rect x="14" y="3" width="7" height="5" rx="1" />
                  <rect x="14" y="12" width="7" height="9" rx="1" />
                  <rect x="3" y="16" width="7" height="5" rx="1" />
                </svg>
                后台管理
              </Button>
            )}
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() => router.push("/settings/password")}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mr-2"
              >
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              修改密码
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={() => router.push(homeHref)}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mr-2"
              >
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
              返回首页
            </Button>
            <Button
              variant="ghost"
              className="w-full justify-start text-red-500 hover:bg-red-50 hover:text-red-600"
              onClick={handleLogout}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mr-2"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              退出登录
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}