"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import {
  formatOrderAmount,
  formatOrderNo,
  formatOrderSpec,
  orderTypeName,
  type OrderInfo,
} from "@/types/escort";

interface OrdersResponse {
  items: OrderInfo[];
  total: number;
  page: number;
  page_size: number;
  status_counts: Record<string, number>;
}

interface AdminOrderDetail extends OrderInfo {
  deal?: {
    deal_id: string;
    status: string;
    final_amount: number | null;
  } | null;
}

const STATUS_LABELS: Record<string, string> = {
  draft: "草稿",
  published: "待接单",
  matching: "匹配中",
  assigned: "已接单",
  arrived: "已到达",
  in_progress: "服务中",
  completed: "已完成",
  cancelled: "已取消",
};

const STATUS_TONES: Record<string, string> = {
  draft: "bg-gray-100 text-gray-500",
  published: "bg-amber-50 text-amber-600",
  matching: "bg-sky-50 text-sky-600",
  assigned: "bg-blue-50 text-blue-600",
  arrived: "bg-sky-50 text-sky-600",
  in_progress: "bg-indigo-50 text-indigo-600",
  completed: "bg-green-50 text-green-600",
  cancelled: "bg-gray-100 text-gray-400",
};

const STATUS_FILTERS = [
  { value: "", label: "全部" },
  { value: "published", label: "待接单" },
  { value: "assigned", label: "已接单" },
  { value: "arrived", label: "已到达" },
  { value: "in_progress", label: "服务中" },
  { value: "completed", label: "已完成" },
  { value: "cancelled", label: "已取消" },
];

const PAGE_SIZE = 20;
const CANCELLABLE = new Set(["draft", "published", "matching", "assigned", "arrived"]);

function formatTime(value?: string | null): string {
  return value ? new Date(value).toLocaleString("zh-CN") : "—";
}

export default function AdminOrdersPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [status, setStatus] = useState("");
  const [orderType, setOrderType] = useState("");
  const [keywordDraft, setKeywordDraft] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<OrderInfo | null>(null);
  const [error, setError] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-orders", status, orderType, keyword, page],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(PAGE_SIZE),
      });
      if (status) params.set("status", status);
      if (orderType) params.set("order_type", orderType);
      if (keyword) params.set("keyword", keyword);
      return apiClient.get<OrdersResponse>(
        `/admin/escort/orders?${params.toString()}`
      );
    },
    enabled: !!user?.roles?.includes("admin"),
    staleTime: 0,
  });

  const detailQuery = useQuery({
    queryKey: ["admin-order-detail", selected?.task_id],
    queryFn: () =>
      apiClient.get<AdminOrderDetail>(
        `/admin/escort/orders/${selected?.task_id}`
      ),
    enabled: !!selected?.task_id,
    staleTime: 0,
  });

  const cancelMutation = useMutation({
    mutationFn: (taskId: string) =>
      apiClient.post(`/admin/escort/orders/${taskId}/cancel`, null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["admin-order-detail"] });
    },
    onError: (e: any) => setError(e.message || "取消失败"),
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
  const counts = data?.status_counts ?? {};
  const detail: AdminOrderDetail | null =
    detailQuery.data ?? (selected as AdminOrderDetail | null);

  const handleCancel = () => {
    if (!selected) return;
    if (!window.confirm(`确定强制取消订单 ${formatOrderNo(selected.order_no, selected.task_id)}？`)) {
      return;
    }
    setError("");
    cancelMutation.mutate(selected.task_id);
  };

  return (
    <div className="app-shell">
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <p className="eyebrow">后台管理</p>
            <h1 className="mt-0.5 text-xl font-bold">订单管理</h1>
          </div>
          <Button variant="ghost" onClick={() => router.push("/dashboard")}>
            返回
          </Button>
        </div>

        {/* 状态筛选 */}
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((item) => {
            const count = item.value
              ? counts[item.value] ?? 0
              : Object.values(counts).reduce((sum, value) => sum + value, 0);
            return (
              <button
                key={item.value || "all"}
                type="button"
                onClick={() => {
                  setStatus(item.value);
                  setPage(1);
                }}
                className={`rounded-full border px-3 py-1 text-xs transition ${
                  status === item.value
                    ? "border-primary bg-primary text-white"
                    : "border-gray-200 bg-white text-gray-600"
                }`}
              >
                {item.label}
                <span className="ml-1 opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        {/* 搜索与类型筛选 */}
        <div className="surface flex flex-wrap gap-2 p-3">
          <input
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm"
            placeholder="搜索订单号、客户、司机或地址"
            value={keywordDraft}
            onChange={(e) => setKeywordDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSearch();
            }}
          />
          <select
            className="rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            value={orderType}
            onChange={(e) => {
              setOrderType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">全部类型</option>
            <option value="REALTIME">实时单</option>
            <option value="SCHEDULED">预约单</option>
          </select>
          <Button onClick={handleSearch}>搜索</Button>
        </div>

        {isLoading ? (
          <div className="p-4 text-sm text-gray-400">加载中...</div>
        ) : (data?.items ?? []).length === 0 ? (
          <div className="surface p-6 text-center text-sm text-gray-400">
            没有符合条件的订单
          </div>
        ) : (
          <div className="space-y-2">
            {(data?.items ?? []).map((order) => (
              <div key={order.task_id} className="surface space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-gray-400">
                    订单 {formatOrderNo(order.order_no, order.task_id)}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      STATUS_TONES[order.status] || "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {STATUS_LABELS[order.status] || order.status}
                  </span>
                </div>
                <p className="text-sm font-medium text-gray-900">
                  {formatOrderSpec(order)}
                  <span className="ml-2 text-xs font-normal text-gray-500">
                    {formatOrderAmount(order)}
                  </span>
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                  <span>客户：{order.demander_name || order.demander_id}</span>
                  <span>
                    司机：
                    {order.assigned_resource_name ||
                      order.assigned_resource_id ||
                      "待接单"}
                  </span>
                  <span>类型：{orderTypeName(order)}</span>
                  <span>
                    {order.order_type === "SCHEDULED" ? "预约单" : "实时单"}
                  </span>
                </div>
                <p className="truncate text-xs text-gray-500">
                  地点：{order.origin_address || "未提供"}
                </p>
                <div className="flex items-center justify-between border-t pt-2">
                  <span className="text-[11px] text-gray-400">
                    下单：{formatTime(order.created_at)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelected(order);
                      setError("");
                    }}
                  >
                    查看详情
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

      {/* 订单详情弹层 */}
      {selected && detail && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl bg-white p-5 shadow-lift">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">订单详情</h2>
                <p className="mt-0.5 text-xs text-gray-400">
                  {formatOrderNo(detail.order_no, detail.task_id)}
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  STATUS_TONES[detail.status] || "bg-gray-100 text-gray-500"
                }`}
              >
                {STATUS_LABELS[detail.status] || detail.status}
              </span>
            </div>

            <div className="space-y-1.5 text-sm">
              <DetailRow label="服务规格" value={formatOrderSpec(detail)} />
              <DetailRow label="订单金额" value={formatOrderAmount(detail)} />
              <DetailRow label="订单类型" value={orderTypeName(detail)} />
              <DetailRow
                label="服务方式"
                value={detail.order_type === "SCHEDULED" ? "预约单" : "实时单"}
              />
              {detail.scheduled_at && (
                <DetailRow label="预约时间" value={formatTime(detail.scheduled_at)} />
              )}
              <DetailRow
                label="客户"
                value={`${detail.demander_name || "未命名"}（${detail.demander_id}）`}
              />
              <DetailRow
                label="司机"
                value={
                  detail.assigned_resource_name ||
                  detail.assigned_resource_id ||
                  "待接单"
                }
              />
              <DetailRow label="服务地点" value={detail.origin_address || "未提供"} />
              {detail.remark && <DetailRow label="备注" value={detail.remark} />}
              <DetailRow label="下单时间" value={formatTime(detail.created_at)} />
              {detail.claimed_at && (
                <DetailRow label="接单时间" value={formatTime(detail.claimed_at)} />
              )}
              {detail.check_in_at && (
                <DetailRow label="签到时间" value={formatTime(detail.check_in_at)} />
              )}
              {detail.check_out_at && (
                <DetailRow label="签退时间" value={formatTime(detail.check_out_at)} />
              )}
              {detail.settled_amount != null && (
                <DetailRow
                  label="结算金额"
                  value={`¥${Number(detail.settled_amount).toFixed(2)}`}
                />
              )}
              <DetailRow
                label="交易状态"
                value={
                  detail.deal
                    ? `${detail.deal.status}${
                        detail.deal.final_amount != null
                          ? ` · ¥${Number(detail.deal.final_amount).toFixed(2)}`
                          : ""
                      }`
                    : "未建立"
                }
              />
            </div>

            {error && <p className="text-xs text-red-500">{error}</p>}

            <div className="flex justify-between gap-2 pt-1">
              <Button variant="ghost" onClick={() => setSelected(null)}>
                关闭
              </Button>
              {CANCELLABLE.has(detail.status) && (
                <Button
                  variant="outline"
                  className="text-red-500 hover:bg-red-50 hover:text-red-600"
                  onClick={handleCancel}
                  disabled={cancelMutation.isPending}
                >
                  {cancelMutation.isPending ? "取消中..." : "强制取消订单"}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 border-b pb-1.5">
      <span className="shrink-0 text-gray-500">{label}</span>
      <span className="text-right text-gray-800">{value}</span>
    </div>
  );
}
