"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

interface AdminServiceItem {
  code: string;
  group: string;
  name: string;
  unit: string;
  unit_price: number;
  price_note: string;
  description: string;
  item_label?: string | null;
  item_options: string[];
  enabled: boolean;
  visible: boolean;
  sort: number;
}

interface ServiceFormState {
  code: string | null;
  name: string;
  price: string;
  description: string;
  itemsText: string;
}

const EMPTY_FORM: ServiceFormState = {
  code: null,
  name: "",
  price: "",
  description: "",
  itemsText: "",
};

/** 解析服务项目：支持换行、逗号、顿号分隔。 */
function parseItems(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/[,，、\n]/)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

export default function AdminServicesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [form, setForm] = useState<ServiceFormState | null>(null);
  const [formError, setFormError] = useState("");

  const { data: items, isLoading } = useQuery({
    queryKey: ["admin-service-catalog"],
    queryFn: () => apiClient.get<AdminServiceItem[]>("/admin/escort/services"),
    enabled: !!user?.roles?.includes("admin"),
    staleTime: 0,
  });

  const saveMutation = useMutation({
    mutationFn: (payload: ServiceFormState) => {
      const body = {
        name: payload.name.trim(),
        price: Number(payload.price),
        description: payload.description.trim(),
        items: parseItems(payload.itemsText),
      };
      return payload.code
        ? apiClient.put(`/admin/escort/services/${payload.code}`, body)
        : apiClient.post("/admin/escort/services", body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-service-catalog"] });
      queryClient.invalidateQueries({ queryKey: ["service-catalog"] });
      setForm(null);
      setFormError("");
    },
    onError: (error: any) => {
      setFormError(error.message || "保存失败");
    },
  });

  const removeMutation = useMutation({
    mutationFn: (code: string) => apiClient.delete(`/admin/escort/services/${code}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-service-catalog"] });
      queryClient.invalidateQueries({ queryKey: ["service-catalog"] });
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (code: string) =>
      apiClient.post(`/admin/escort/services/${code}/restore`, null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-service-catalog"] });
      queryClient.invalidateQueries({ queryKey: ["service-catalog"] });
    },
  });

  if (user && !user.roles?.includes("admin")) {
    return <div className="p-4">权限不足</div>;
  }

  const openCreate = () => {
    setForm({ ...EMPTY_FORM });
    setFormError("");
  };

  const openEdit = (item: AdminServiceItem) => {
    setForm({
      code: item.code,
      name: item.name,
      price: String(item.unit_price),
      description: item.description,
      itemsText: item.item_options.join("\n"),
    });
    setFormError("");
  };

  const handleSubmit = () => {
    if (!form) return;
    if (!form.name.trim()) {
      setFormError("请填写服务名称");
      return;
    }
    if (form.price === "" || Number.isNaN(Number(form.price)) || Number(form.price) < 0) {
      setFormError("请填写正确的价格");
      return;
    }
    saveMutation.mutate(form);
  };

  const handleDelete = (item: AdminServiceItem) => {
    if (!window.confirm(`确定删除「${item.name}」？删除后用户端不再展示，历史订单不受影响。`)) {
      return;
    }
    removeMutation.mutate(item.code);
  };

  const statusOf = (item: AdminServiceItem) => {
    if (!item.enabled) return { label: "已下架", tone: "bg-red-50 text-red-500" };
    if (!item.visible) return { label: "已隐藏", tone: "bg-gray-100 text-gray-500" };
    return { label: "已上架", tone: "bg-green-50 text-green-600" };
  };

  return (
    <div className="app-shell">
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="eyebrow">后台管理</p>
            <h1 className="mt-0.5 text-xl font-bold">服务类型管理</h1>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={() => router.push("/dashboard")}>
              返回
            </Button>
            <Button onClick={openCreate}>新增服务类型</Button>
          </div>
        </div>

        <p className="text-xs text-gray-500">
          服务名称、服务项目与价格保存后，用户端服务页与下单页即时生效；删除为下架，可随时恢复。
        </p>

        {isLoading ? (
          <div className="p-4 text-sm text-gray-400">加载中...</div>
        ) : (items ?? []).length === 0 ? (
          <div className="surface p-6 text-center text-sm text-gray-400">
            暂无服务类型
          </div>
        ) : (
          <div className="space-y-2">
            {(items ?? []).map((item) => {
              const status = statusOf(item);
              return (
                <div key={item.code} className="surface space-y-2 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold text-gray-900">
                          {item.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${status.tone}`}
                        >
                          {status.label}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {item.code}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-5 text-gray-500">
                        {item.description || "暂无说明"}
                      </p>
                      {item.item_options.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {item.item_options.map((option) => (
                            <span
                              key={option}
                              className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600"
                            >
                              {option}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-lg font-bold text-gray-900">
                        ¥{item.unit_price}
                      </p>
                      <p className="text-[11px] text-gray-400">
                        元/{item.unit}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 border-t pt-2">
                    <Button size="sm" variant="outline" onClick={() => openEdit(item)}>
                      编辑
                    </Button>
                    {item.enabled ? (
                      <>
                        {!item.visible && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => restoreMutation.mutate(item.code)}
                            disabled={restoreMutation.isPending}
                          >
                            上架展示
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-red-500 hover:bg-red-50 hover:text-red-600"
                          onClick={() => handleDelete(item)}
                          disabled={removeMutation.isPending}
                        >
                          删除
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => restoreMutation.mutate(item.code)}
                        disabled={restoreMutation.isPending}
                      >
                        恢复上架
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 新增/编辑弹层 */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-lift">
            <h2 className="text-lg font-semibold">
              {form.code ? "编辑服务类型" : "新增服务类型"}
            </h2>

            <label className="block space-y-1">
              <span className="text-xs text-gray-500">服务名称</span>
              <input
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                maxLength={40}
                placeholder="如：车辆养护"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-gray-500">价格（元/次）</span>
              <input
                type="number"
                min={0}
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                placeholder="如：120"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-gray-500">服务项目（换行或逗号分隔）</span>
              <textarea
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                rows={4}
                placeholder={"漆面恢复\n车面清洁\n更换机油"}
                value={form.itemsText}
                onChange={(e) => setForm({ ...form, itemsText: e.target.value })}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-gray-500">服务说明（选填）</span>
              <input
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                maxLength={200}
                placeholder="一句话说明服务内容"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>

            {formError && <p className="text-xs text-red-500">{formError}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" onClick={() => setForm(null)}>
                取消
              </Button>
              <Button onClick={handleSubmit} disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "保存中..." : "保存"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
