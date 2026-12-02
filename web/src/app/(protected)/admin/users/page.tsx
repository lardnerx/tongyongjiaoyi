"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

interface AdminUser {
  user_id: string;
  name: string;
  phone: string | null;
  roles: string[];
  active_role: string | null;
  disabled: boolean;
  avatar_url: string | null;
  created_at: string | null;
}

interface UsersResponse {
  items: AdminUser[];
  total: number;
  page: number;
  page_size: number;
}

const ROLE_LABELS: Record<string, string> = {
  demander: "客户",
  supplier: "司机",
  admin: "管理员",
};

const PAGE_SIZE = 20;

export default function AdminUsersPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [keywordDraft, setKeywordDraft] = useState("");
  const [keyword, setKeyword] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  // 重置密码弹层
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-users", keyword, role, status, page],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(PAGE_SIZE),
      });
      if (keyword) params.set("keyword", keyword);
      if (role) params.set("role", role);
      if (status) params.set("status", status);
      return apiClient.get<UsersResponse>(`/admin/users?${params.toString()}`);
    },
    enabled: !!user?.roles?.includes("admin"),
    staleTime: 0,
  });

  const statusMutation = useMutation({
    mutationFn: (payload: { userId: string; disabled: boolean }) =>
      apiClient.put(`/admin/users/${payload.userId}/status`, {
        disabled: payload.disabled,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
  });

  const resetMutation = useMutation({
    mutationFn: (payload: { userId: string; password: string }) =>
      apiClient.post(`/admin/users/${payload.userId}/reset-password`, {
        new_password: payload.password,
      }),
    onSuccess: () => {
      setResetTarget(null);
      setNewPassword("");
      setError("");
    },
    onError: (e: any) => setError(e.message || "重置失败"),
  });

  if (user && !user.roles?.includes("admin")) {
    return <div className="p-4">权限不足</div>;
  }

  const handleSearch = () => {
    setKeyword(keywordDraft.trim());
    setPage(1);
  };

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const handleToggleStatus = (item: AdminUser) => {
    const action = item.disabled ? "启用" : "禁用";
    if (!window.confirm(`确定${action}用户「${item.name}」？`)) return;
    statusMutation.mutate({ userId: item.user_id, disabled: !item.disabled });
  };

  const handleResetSubmit = () => {
    if (!resetTarget) return;
    if (newPassword.length < 6) {
      setError("密码长度不能少于 6 位");
      return;
    }
    resetMutation.mutate({ userId: resetTarget.user_id, password: newPassword });
  };

  return (
    <div className="app-shell">
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="eyebrow">后台管理</p>
            <h1 className="mt-0.5 text-xl font-bold">用户管理</h1>
          </div>
          <Button variant="ghost" onClick={() => router.push("/dashboard")}>
            返回
          </Button>
        </div>

        {/* 筛选 */}
        <div className="surface space-y-3 p-3">
          <div className="flex flex-wrap gap-2">
            <input
              className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm"
              placeholder="搜索昵称、手机号或用户 ID"
              value={keywordDraft}
              onChange={(e) => setKeywordDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSearch();
              }}
            />
            <Button onClick={handleSearch}>搜索</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
              value={role}
              onChange={(e) => {
                setRole(e.target.value);
                setPage(1);
              }}
            >
              <option value="">全部角色</option>
              <option value="demander">客户</option>
              <option value="supplier">司机</option>
              <option value="admin">管理员</option>
            </select>
            <select
              className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="">全部状态</option>
              <option value="active">正常</option>
              <option value="disabled">已禁用</option>
            </select>
            <span className="self-center text-xs text-gray-400">
              共 {total} 位用户
            </span>
          </div>
        </div>

        {isLoading ? (
          <div className="p-4 text-sm text-gray-400">加载中...</div>
        ) : (data?.items ?? []).length === 0 ? (
          <div className="surface p-6 text-center text-sm text-gray-400">
            没有符合条件的用户
          </div>
        ) : (
          <div className="space-y-2">
            {(data?.items ?? []).map((item) => (
              <div key={item.user_id} className="surface space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[15px] font-semibold text-gray-900">
                        {item.name || "未设置昵称"}
                      </span>
                      {item.roles.map((roleCode) => (
                        <span
                          key={roleCode}
                          className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] text-blue-600"
                        >
                          {ROLE_LABELS[roleCode] || roleCode}
                        </span>
                      ))}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          item.disabled
                            ? "bg-red-50 text-red-500"
                            : "bg-green-50 text-green-600"
                        }`}
                      >
                        {item.disabled ? "已禁用" : "正常"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-gray-500">
                      {item.phone || "未绑定手机号"} · {item.user_id}
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-400">
                      {item.created_at
                        ? `注册时间：${new Date(item.created_at).toLocaleString("zh-CN")}`
                        : "注册时间：—"}
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2 border-t pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setResetTarget(item);
                      setNewPassword("");
                      setError("");
                    }}
                  >
                    重置密码
                  </Button>
                  <Button
                    size="sm"
                    variant={item.disabled ? "outline" : "ghost"}
                    className={
                      item.disabled
                        ? ""
                        : "text-red-500 hover:bg-red-50 hover:text-red-600"
                    }
                    onClick={() => handleToggleStatus(item)}
                    disabled={statusMutation.isPending || item.user_id === user?.user_id}
                  >
                    {item.disabled ? "启用" : "禁用"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 分页 */}
        {total > PAGE_SIZE && (
          <div className="flex items-center justify-center gap-3 text-sm">
            <Button
              size="sm"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            >
              上一页
            </Button>
            <span className="text-xs text-gray-500">
              {page} / {totalPages}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
            >
              下一页
            </Button>
          </div>
        )}
      </div>

      {/* 重置密码弹层 */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 shadow-lift">
            <h2 className="text-lg font-semibold">重置密码</h2>
            <p className="text-xs text-gray-500">
              为「{resetTarget.name || resetTarget.user_id}」设置新密码，保存后立即生效。
            </p>
            <input
              type="password"
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              placeholder="新密码（至少 6 位）"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            {error && <p className="text-xs text-red-500">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setResetTarget(null)}>
                取消
              </Button>
              <Button onClick={handleResetSubmit} disabled={resetMutation.isPending}>
                {resetMutation.isPending ? "保存中..." : "确认重置"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
