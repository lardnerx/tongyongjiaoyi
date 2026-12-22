"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth-store";
import { apiClient, ApiError } from "@/lib/api-client";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SiteFooter } from "@/components/site-footer";
import type { TokenResponse, UserInfo, LoginRequest } from "@/types/api";

export default function LoginPage() {
  const router = useRouter();
  const { setTokens, setUser, logout } = useAuthStore();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPhone = phone.trim();
    if (!trimmedPhone) {
      setError("请输入手机号");
      return;
    }
    // 中国大陆手机号：1 开头、第二位 3-9、共 11 位
    if (!/^1[3-9]\d{9}$/.test(trimmedPhone)) {
      setError("请输入正确的 11 位大陆手机号");
      return;
    }
    if (!password) {
      setError("请输入密码");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // 1. 登录获取 token
      const tokenResp = await apiClient.post<TokenResponse>("/auth/login", {
        credential_type: "phone",
        token: trimmedPhone,
        password,
      } as LoginRequest & { password?: string });
      setTokens(tokenResp.access_token, tokenResp.refresh_token);

      // 2. 获取用户信息
      const userInfo = await apiClient.get<UserInfo>("/auth/me");
      setUser(userInfo);

      // 3. 管理员进入工作台，司机直接进接单大厅，客户进入服务列表
      router.push(
        userInfo.roles?.includes("admin")
          ? "/dashboard"
          : userInfo.active_role === "supplier"
            ? "/escort/coach"
            : "/services"
      );
    } catch (err) {
      // 1001 为无效凭据（手机号未注册或密码错误），统一提示，避免账号枚举
      if (err instanceof ApiError && err.code === 1001) {
        setError("手机号或密码错误");
      } else {
        setError(err instanceof Error ? err.message : "登录失败");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_420px_at_50%_-10%,rgba(13,148,136,0.16),transparent_62%)]" />
      <Card className="relative w-full max-w-md border-border/70 shadow-lift">
        <CardHeader className="space-y-0 pb-6 pt-8">
          <div className="flex flex-col items-center gap-4">
            <Image
              src="/brand/duck-logo.jpg"
              alt="即时百分百吉祥物"
              width={56}
              height={56}
              className="h-14 w-14 rounded-2xl object-cover shadow-lift"
              priority
            />
            <div className="flex flex-col items-center gap-2">
              <CardTitle className="text-center text-2xl font-semibold tracking-tight">
                即时百分百
              </CardTitle>
              <div className="flex items-center gap-2">
                <span className="h-px w-6 bg-gray-200" />
                <span className="mr-[-0.25em] text-[11px] font-medium tracking-[0.25em] text-gray-400">
                  在线服务
                </span>
                <span className="h-px w-6 bg-gray-200" />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">手机号</label>
              <Input
                type="tel"
                inputMode="numeric"
                maxLength={11}
                placeholder="请输入 11 位大陆手机号"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">密码</label>
              <Input
                type="password"
                placeholder="请输入登录密码"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
              />
            </div>
            {error && <p className="text-sm text-red-500">{error}</p>}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "登录中..." : "登录"}
            </Button>
            <div className="text-center">
              <Link href="/reset-password" className="text-sm text-blue-500 hover:underline">
                忘记密码？
              </Link>
            </div>
          </form>
          <div className="mt-4 text-center text-sm text-gray-500">
            还没有账号？{" "}
            <Link
              href="/register"
              onClick={() => logout()}
              className="text-blue-500 hover:underline"
            >
              立即注册
            </Link>
          </div>
          <p className="mt-4 text-center text-xs leading-relaxed text-gray-400">
            登录即表示您已阅读并同意
            <Link href="/terms" className="text-gray-500 hover:underline">
              《用户协议》
            </Link>
            和
            <Link href="/privacy" className="text-gray-500 hover:underline">
              《隐私政策》
            </Link>
          </p>
        </CardContent>
      </Card>
      <div className="relative w-full max-w-md">
        <SiteFooter />
      </div>
    </div>
  );
}
