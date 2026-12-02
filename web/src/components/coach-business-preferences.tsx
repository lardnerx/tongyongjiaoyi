"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface BusinessOption {
  code: string;
  name: string;
  kind: string;
}

interface PreferencesData {
  /** null 表示未设置，默认接收全部业务。 */
  service_types: string[] | null;
  options: BusinessOption[];
}

/** 司机业务选择：抢单大厅只展示勾选业务对应的订单。 */
export default function CoachBusinessPreferences() {
  const { data, isLoading } = useQuery({
    queryKey: ["coach-preferences"],
    queryFn: () => apiClient.get<PreferencesData>("/escort/coach/preferences"),
    staleTime: 0,
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!data || initialized) return;
    setSelected(
      data.service_types ?? data.options.map((option) => option.code)
    );
    setInitialized(true);
  }, [data, initialized]);

  const options = data?.options ?? [];

  const toggle = (code: string) => {
    setMessage("");
    setError("");
    setSelected((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      // 全选时传 null：后续新增服务类型自动纳入接单范围
      const payload =
        selected.length === options.length ? null : selected;
      const saved = await apiClient.put<PreferencesData>(
        "/escort/coach/preferences",
        { service_types: payload }
      );
      setSelected(saved.service_types ?? saved.options.map((o) => o.code));
      setMessage("已保存，接单大厅将按勾选结果展示");
    } catch (e: any) {
      setError(e.message || "保存失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">业务选择</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs text-gray-500">
          勾选可接的业务，抢单大厅只展示对应服务项目的订单。
        </p>
        {isLoading ? (
          <p className="text-sm text-gray-400">加载中...</p>
        ) : options.length === 0 ? (
          <p className="text-sm text-gray-400">暂无可选业务</p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {options.map((option) => {
              const active = selected.includes(option.code);
              return (
                <button
                  key={option.code}
                  type="button"
                  onClick={() => toggle(option.code)}
                  className={cn(
                    "flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition",
                    active
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-gray-200 bg-white text-gray-600 hover:border-gray-300"
                  )}
                >
                  <span
                    className={cn(
                      "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                      active
                        ? "border-primary bg-primary text-white"
                        : "border-gray-300 bg-white"
                    )}
                  >
                    {active && (
                      <svg
                        className="h-3 w-3"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    )}
                  </span>
                  <span className="truncate">{option.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {message && <p className="text-xs text-green-600">{message}</p>}
        {error && <p className="text-xs text-red-500">{error}</p>}

        <Button
          className="w-full"
          onClick={handleSave}
          disabled={saving || isLoading || options.length === 0}
        >
          {saving ? "保存中..." : "保存业务选择"}
        </Button>
      </CardContent>
    </Card>
  );
}
