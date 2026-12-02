"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

interface AdminAccount {
  user_id: string;
  name: string;
  phone: string | null;
  roles: string[];
  created_at: string | null;
}

export default function AdminAccountPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout } = useAuthStore();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [initialized, setInitialized] = useState(false);

  const { data: account, isLoading } = useQuery({
    queryKey: ["admin-account"],
    queryFn: () => apiClient.get<AdminAccount>("/admin/account"),
    enabled: !!user?.roles?.includes("admin"),
    staleTime: 0,
  });

  useEffect(() => {
    if (!account || initialized) return;
    setName(account.name || "");
    setPhone(account.phone || "");
    setInitialized(true);
  }, [account, initialized]);

  const saveMutation = useMutation({
    mutationFn: () =>
      apiClient.put<AdminAccount>("/admin/account", {
        name,
        phone,
        current_password: currentPassword,
        new_password: newPassword || null,
      }),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["admin-account"] });
      setCurrentPassword("");
      const credentialsChanged =
        saved.phone !== account?.phone || newPassword.length > 0;
      setNewPassword("");
      if (credentialsChanged) {
        window.alert("登录手机号或密码已更新，请使用新凭据重新登录");
        logout();
        router.push("/login");
        return;
      }
      setMessage("账号信息已保存");
    },
    onError: (e: any) => setError(e.message || "保存失败"),
  });

  if (user && !user.roles?.includes("admin")) {
    return <div className="p-4">权限不足</div>;
  }

  const handleSubmit = () => {
    setMessage("");
    setError("");
    if (name.trim().length === 0) {
      setError("请填写管理员昵称");
      return;
    }
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) {
      setError("请输入正确的 11 位大陆手机号");
      return;
    }
    if (!currentPassword) {
      setError("请输入当前密码");
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setError("新密码长度不能少于 6 位");
      return;
    }
    saveMutation.mutate();
  };

  return (
    <div className="app-shell">
      <div className="mx-auto w-full max-w-lg space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="eyebrow">后台管理</p>
            <h1 className="mt-0.5 text-xl font-bold">管理员账号</h1>
          </div>
          <Button variant="ghost" onClick={() => router.push("/dashboard")}>
            返回
          </Button>
        </div>

        <div className="surface space-y-4 p-5">
          {isLoading ? (
            <p className="text-sm text-gray-400">加载中...</p>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="text-xs text-gray-500">管理员昵称</span>
                <input
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-gray-500">登录手机号（用户名）</span>
                <input
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                  maxLength={11}
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>

              <div className="border-t pt-3" />

              <label className="block space-y-1">
                <span className="text-xs text-gray-500">当前密码（必填）</span>
                <input
                  type="password"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                  placeholder="用于验证身份"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-gray-500">
                  新密码（留空表示不修改，至少 6 位）
                </span>
                <input
                  type="password"
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                  placeholder="••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>

              {message && <p className="text-xs text-green-600">{message}</p>}
              {error && <p className="text-xs text-red-500">{error}</p>}

              <Button
                className="w-full"
                onClick={handleSubmit}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? "保存中..." : "保存修改"}
              </Button>

              <p className="text-[11px] leading-5 text-gray-400">
                修改手机号或密码后需要重新登录；当前登录令牌在过期前仍有效。
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
