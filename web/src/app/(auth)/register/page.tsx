"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuthStore } from "@/lib/auth-store";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { SiteFooter } from "@/components/site-footer";
import type { TokenResponse, UserInfo, RegisterRequest } from "@/types/api";

/** 注册身份选项：客户（会员）发出订单，司机负责接单。 */
const ROLE_OPTIONS = [
  {
    value: "demander",
    title: "客户（会员）",
    description: "发布订单，呼叫服务",
  },
  {
    value: "supplier",
    title: "司机",
    description: "在线接单，提供服务",
  },
] as const;

/** 司机证件：驾驶证、行驶证、网约车驾驶证。 */
const DRIVER_DOC_FIELDS = [
  { kind: "driving_license", label: "驾驶证" },
  { kind: "vehicle_license", label: "行驶证" },
  { kind: "ride_hailing_license", label: "网约车驾驶证" },
] as const;

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1";

export default function RegisterPage() {
  const router = useRouter();
  const { setTokens, setUser } = useAuthStore();
  const [role, setRole] = useState<"" | "demander" | "supplier">("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  // 注册短信验证码（短信仅用于注册）
  const [smsCode, setSmsCode] = useState("");
  const [sendingCode, setSendingCode] = useState(false);
  const [countdown, setCountdown] = useState(0);
  // 司机注册资料（用于审核与后续筛选抢单司机）
  const [realName, setRealName] = useState("");
  const [gender, setGender] = useState<"" | "male" | "female">("");
  const [birthMonth, setBirthMonth] = useState("");
  const [plateNo, setPlateNo] = useState("");
  const [licenseIssueMonth, setLicenseIssueMonth] = useState("");
  // 车型、车辆启用时间、服务地区
  const [carModel, setCarModel] = useState("");
  const [vehicleUseMonth, setVehicleUseMonth] = useState("");
  const [region, setRegion] = useState("");
  // 证件照片地址（kind -> url），选择后立即上传
  const [docUrls, setDocUrls] = useState<Record<string, string>>({});
  const [uploadingDoc, setUploadingDoc] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 验证码重发倒计时
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  // 获取注册短信验证码（短信仅用于注册）
  const handleSendCode = async () => {
    const trimmedPhone = phone.trim();
    if (!/^1[3-9]\d{9}$/.test(trimmedPhone)) {
      setError("请输入正确的 11 位大陆手机号");
      return;
    }
    setSendingCode(true);
    setError(null);
    try {
      const resp = await apiClient.post<{ expires_in: number; resend_after: number }>(
        "/auth/sms-code",
        { phone: trimmedPhone }
      );
      setCountdown(resp?.resend_after ?? 60);
    } catch (err) {
      setError(err instanceof Error ? err.message : "验证码发送失败，请重试");
    } finally {
      setSendingCode(false);
    }
  };

  // 上传司机证件照片（注册前调用，无需登录）
  const handleDocSelect = async (kind: string, file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("证件照片仅支持图片文件");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("证件照片不能超过 5MB");
      return;
    }
    setError(null);
    setUploadingDoc(kind);
    try {
      const formData = new FormData();
      formData.append("file", file, file.name || "doc.png");
      const resp = await apiClient.upload<{ url: string }>(
        `/auth/driver-docs?kind=${kind}`,
        formData
      );
      setDocUrls((prev) => ({ ...prev, [kind]: resp.url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "证件上传失败，请重试");
    } finally {
      setUploadingDoc("");
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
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
    if (!/^\d{6}$/.test(smsCode.trim())) {
      setError("请输入 6 位短信验证码");
      return;
    }
    if (!role) {
      setError("请选择注册身份（客户或司机）");
      return;
    }
    if (!name) {
      setError("请输入昵称");
      return;
    }
    if (!password) {
      setError("请设置登录密码");
      return;
    }
    if (password.length < 6) {
      setError("密码长度不能少于6位");
      return;
    }
    // 司机需填写完整资料，供审核与后续抢单筛选
    if (role === "supplier") {
      if (realName.trim().length < 2) {
        setError("请输入真实姓名（2-20 个字）");
        return;
      }
      if (!gender) {
        setError("请选择性别");
        return;
      }
      if (!birthMonth) {
        setError("请选择出生年月");
        return;
      }
      if (!plateNo.trim()) {
        setError("请输入车牌号码");
        return;
      }
      if (!licenseIssueMonth) {
        setError("请选择获得驾驶证年月");
        return;
      }
      if (carModel.trim().length < 2) {
        setError("请输入车型（2-30 个字）");
        return;
      }
      if (!vehicleUseMonth) {
        setError("请选择车辆启用时间");
        return;
      }
      if (!region) {
        setError("请选择服务地区（目前仅支持深圳）");
        return;
      }
      for (const doc of DRIVER_DOC_FIELDS) {
        if (!docUrls[doc.kind]) {
          setError(`请上传${doc.label}照片`);
          return;
        }
      }
    }
    if (!agreed) {
      setError("请先阅读并同意《用户协议》和《隐私政策》");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      // 1. 注册获取 token
      const tokenResp = await apiClient.post<TokenResponse>("/auth/register", {
        phone: trimmedPhone,
        name,
        password,
        verify_code: smsCode.trim(),
        role,
        ...(role === "supplier"
          ? {
              real_name: realName.trim(),
              gender,
              birth_month: birthMonth,
              plate_no: plateNo.trim().toUpperCase(),
              license_issue_month: licenseIssueMonth,
              car_model: carModel.trim(),
              vehicle_use_month: vehicleUseMonth,
              region,
              driving_license_url: docUrls["driving_license"],
              vehicle_license_url: docUrls["vehicle_license"],
              ride_hailing_license_url: docUrls["ride_hailing_license"],
            }
          : {}),
      } as RegisterRequest & { password?: string });
      setTokens(tokenResp.access_token, tokenResp.refresh_token);

      // 2. 获取用户信息
      const userInfo = await apiClient.get<UserInfo>("/auth/me");
      setUser(userInfo);

      // 3. 客户进入服务列表，司机直接进入接单大厅
      router.push(role === "supplier" ? "/escort/coach" : "/services");
    } catch (err) {
      setError(err instanceof Error ? err.message : "注册失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-gray-50 px-4 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(0,0,0,0.05),transparent_55%)]" />
      <Card className="relative w-full max-w-md border-gray-200/80 shadow-sm">
        <CardHeader>
          <CardTitle className="text-center text-2xl">注册即时百分百</CardTitle>
          <CardDescription className="text-center">
            选择身份后创建账号，客户叫单、司机接单
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">注册身份</label>
              <div className="grid grid-cols-2 gap-3">
                {ROLE_OPTIONS.map((option) => {
                  const selected = role === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setRole(option.value);
                        setError(null);
                      }}
                      disabled={loading}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? "border-gray-900 bg-gray-900 text-white"
                          : "border-gray-200 bg-white text-gray-700 hover:border-gray-400"
                      }`}
                    >
                      <div className="text-sm font-medium">{option.title}</div>
                      <div
                        className={`mt-1 text-xs ${
                          selected ? "text-gray-300" : "text-gray-500"
                        }`}
                      >
                        {option.description}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-gray-400">
                注册后身份不可更改，客户负责发出订单，司机负责接单
              </p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">昵称</label>
              <Input
                type="text"
                placeholder="请输入您的昵称"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">手机号</label>
              <div className="flex gap-2">
                <Input
                  type="tel"
                  inputMode="numeric"
                  maxLength={11}
                  placeholder="请输入 11 位大陆手机号"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                  disabled={loading}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={handleSendCode}
                  disabled={loading || sendingCode || countdown > 0}
                >
                  {countdown > 0
                    ? `${countdown}s 后重发`
                    : sendingCode
                      ? "发送中..."
                      : "获取验证码"}
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">短信验证码</label>
              <Input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="请输入 6 位验证码"
                value={smsCode}
                onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ""))}
                disabled={loading}
              />
              <p className="text-xs text-gray-400">验证码 5 分钟内有效，仅用于注册验证</p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">密码</label>
              <Input
                type="password"
                placeholder="至少6位字符"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
              />
            </div>
            {/* 司机资料：用于审核与后续筛选抢单司机 */}
            {role === "supplier" && (
              <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50/70 p-3">
                <div>
                  <p className="text-sm font-medium">司机信息</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    请填写真实信息，用于资质审核与订单匹配；手机号使用上方填写的号码。
                  </p>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">真实姓名</label>
                  <Input
                    type="text"
                    placeholder="请输入证件上的真实姓名"
                    value={realName}
                    maxLength={20}
                    onChange={(e) => setRealName(e.target.value)}
                    disabled={loading}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">性别</label>
                  <select
                    className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm shadow-sm focus-visible:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
                    value={gender}
                    onChange={(e) =>
                      setGender(e.target.value as "" | "male" | "female")
                    }
                    disabled={loading}
                  >
                    <option value="">请选择性别</option>
                    <option value="male">男</option>
                    <option value="female">女</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">出生年月</label>
                    <Input
                      type="month"
                      value={birthMonth}
                      onChange={(e) => setBirthMonth(e.target.value)}
                      disabled={loading}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">获得驾驶证年月</label>
                    <Input
                      type="month"
                      value={licenseIssueMonth}
                      onChange={(e) => setLicenseIssueMonth(e.target.value)}
                      disabled={loading}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">车牌号码</label>
                  <Input
                    type="text"
                    placeholder="如：粤B12345"
                    value={plateNo}
                    maxLength={10}
                    onChange={(e) => setPlateNo(e.target.value.toUpperCase())}
                    disabled={loading}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">车型</label>
                  <Input
                    type="text"
                    placeholder="如：丰田卡罗拉 1.8L"
                    value={carModel}
                    maxLength={30}
                    onChange={(e) => setCarModel(e.target.value)}
                    disabled={loading}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <label className="text-sm font-medium">车辆启用时间</label>
                    <Input
                      type="month"
                      value={vehicleUseMonth}
                      onChange={(e) => setVehicleUseMonth(e.target.value)}
                      disabled={loading}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">服务地区</label>
                    <select
                      className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-sm shadow-sm focus-visible:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/25"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      disabled={loading}
                    >
                      <option value="">请选择地区</option>
                      <option value="深圳">深圳</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">证件照片</label>
                  <div className="grid grid-cols-3 gap-2">
                    {DRIVER_DOC_FIELDS.map((doc) => {
                      const url = docUrls[doc.kind];
                      const uploading = uploadingDoc === doc.kind;
                      return (
                        <div key={doc.kind} className="space-y-1">
                          <div className="relative flex h-20 items-center justify-center overflow-hidden rounded-lg border border-dashed border-gray-300 bg-white">
                            {url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={`${API_BASE_URL.replace("/api/v1", "")}${url}`}
                                alt={doc.label}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-xs text-gray-400">未上传</span>
                            )}
                            {uploading && (
                              <span className="absolute inset-0 flex items-center justify-center bg-white/75 text-xs text-gray-600">
                                上传中...
                              </span>
                            )}
                          </div>
                          <label
                            className={`block cursor-pointer rounded-md border border-gray-300 bg-white py-1 text-center text-xs ${
                              loading || uploading
                                ? "cursor-not-allowed text-gray-300"
                                : "text-gray-600 hover:border-gray-400"
                            }`}
                          >
                            {url ? `重新上传${doc.label}` : `上传${doc.label}`}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              disabled={loading || uploading}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                void handleDocSelect(doc.kind, file);
                              }}
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-gray-400">
                    请上传清晰完整的证件照片，仅用于资质审核，不会对外展示。
                  </p>
                </div>
              </div>
            )}
            {error && <p className="text-sm text-red-500">{error}</p>}
            <label className="flex cursor-pointer items-start gap-2 text-xs leading-relaxed text-gray-500">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                disabled={loading}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 accent-gray-900"
              />
              <span>
                我已阅读并同意
                <Link href="/terms" className="text-gray-700 hover:underline">
                  《用户协议》
                </Link>
                和
                <Link href="/privacy" className="text-gray-700 hover:underline">
                  《隐私政策》
                </Link>
              </span>
            </label>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "注册中..." : "注册"}
            </Button>
          </form>
          <div className="mt-4 text-center text-sm text-gray-500">
            已有账号？{" "}
            <Link href="/login" className="text-blue-500 hover:underline">
              立即登录
            </Link>
          </div>
        </CardContent>
      </Card>
      <div className="relative w-full max-w-md">
        <SiteFooter />
      </div>
    </div>
  );
}