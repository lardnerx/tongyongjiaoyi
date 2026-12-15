"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth-store";
import { apiClient } from "@/lib/api-client";
import { useWsEvent } from "@/hooks/use-ws-events";
import { useOrderRealtimeStore } from "@/lib/order-realtime-store";
import {
  isSoundEnabled,
  notifyNewOrder,
  playAlertTone,
  playSuccessTone,
  setSoundEnabled,
  speak,
} from "@/lib/notification-sound";
import { MapView, loadAmapSDK, reverseGeocodeAddress } from "@/components/map-view";
import { NavigationDialog } from "@/components/navigation-dialog";
import { Button } from "@/components/ui/button";
import type { OrderInfo } from "@/types/escort";
import {
  formatOrderAmount,
  formatOrderDetail,
  formatOrderNo,
  isServiceOrder,
  orderTypeName,
} from "@/types/escort";

interface OrderWithLocation extends OrderInfo {
  origin_lat?: number;
  origin_lng?: number;
}

/** 两点间球面距离（公里）。 */
function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export default function CoachHallPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [pendingOrders, setPendingOrders] = useState<OrderWithLocation[]>([]);
  const [claimedOrders, setClaimedOrders] = useState<OrderWithLocation[]>([]);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [mapMode, setMapMode] = useState(false);
  const [driverPos, setDriverPos] = useState<{ lat: number; lng: number } | null>(null);
  const [driverAddress, setDriverAddress] = useState("");
  // 抢单成功后的导航弹层：司机当前位置 → 客户上车点
  const [navTarget, setNavTarget] = useState<{
    taskId: string;
    lat: number;
    lng: number;
    address: string | null;
  } | null>(null);
  const { claimedOrderIds } = useOrderRealtimeStore();
  // 新单弹窗与提示音开关
  const [soundOn, setSoundOn] = useState(true);
  const [orderToast, setOrderToast] = useState<{
    order: OrderWithLocation;
    count: number;
  } | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);

  useEffect(() => {
    setSoundOn(isSoundEnabled());
  }, []);

  // 弹窗 8 秒后自动关闭
  useEffect(() => {
    if (!orderToast) return;
    const timer = setTimeout(() => setOrderToast(null), 8000);
    return () => clearTimeout(timer);
  }, [orderToast]);

  /** 新订单提示：弹窗 + 提示音 + 语音播报（首次加载不提示）。 */
  const announceNewOrders = useCallback((fresh: OrderWithLocation[]) => {
    if (fresh.length === 0) return;
    setOrderToast({ order: fresh[0], count: fresh.length });
    notifyNewOrder();
  }, []);

  // 教练上线（同时把当前位置解析成具体地址，供大厅展示）
  useEffect(() => {
    if (!user?.user_id) return;
    const goOnline = (lat: number, lng: number) => {
      setDriverPos({ lat, lng });
      apiClient
        .post(`/escort/coaches/${user.user_id}/online`, { lat, lng })
        .catch(() => {});
      loadAmapSDK()
        .then(() => reverseGeocodeAddress(lat, lng))
        .then((address) => {
          if (address) setDriverAddress(address);
        })
        .catch(() => {});
    };
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => goOnline(pos.coords.latitude, pos.coords.longitude),
        () => goOnline(39.9, 116.4)
      );
    } else {
      goOnline(39.9, 116.4);
    }
    return () => {
      apiClient.post(`/escort/coaches/${user.user_id}/offline`, null).catch(() => {});
    };
  }, [user?.user_id]);

  // 进入大厅时主动拉取待抢订单并定期刷新：WS 推送是实时通道，
  // 司机下单时不在线或刷新页面后会错过推送，需要靠拉取补齐。
  useEffect(() => {
    let cancelled = false;
    const loadAvailable = async () => {
      try {
        const list = await apiClient.get<OrderWithLocation[]>("/escort/orders/available");
        if (cancelled || !Array.isArray(list)) return;
        // 找出本次拉取中新增的订单，用于弹窗与语音提示
        const fresh = list.filter((o) => !knownIdsRef.current.has(o.task_id));
        list.forEach((o) => knownIdsRef.current.add(o.task_id));
        if (initialLoadedRef.current && fresh.length > 0) {
          announceNewOrders(fresh as OrderWithLocation[]);
        }
        initialLoadedRef.current = true;
        setPendingOrders((prev) => {
          const merged = new Map(prev.map((o) => [o.task_id, o]));
          for (const order of list) {
            const existing = merged.get(order.task_id);
            // 以接口数据为准（补齐订单号/客户姓名/坐标），但绝不丢失已有坐标
            merged.set(
              order.task_id,
              existing
                ? {
                    ...existing,
                    ...order,
                    origin_lat: order.origin_lat ?? existing.origin_lat,
                    origin_lng: order.origin_lng ?? existing.origin_lng,
                    order_no: order.order_no ?? existing.order_no,
                    demander_name: order.demander_name ?? existing.demander_name,
                  }
                : order
            );
          }
          return Array.from(merged.values());
        });
      } catch {
        // 拉取失败时依赖 WS 推送
      }
    };
    loadAvailable();
    const timer = setInterval(loadAvailable, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [announceNewOrders]);

  // 已抢订单（自己抢到 + 被他人抢走）：区分标识依赖后端返回的 claimed_by_me
  useEffect(() => {
    let cancelled = false;
    const loadClaimed = async () => {
      try {
        const list = await apiClient.get<OrderWithLocation[]>(
          "/escort/orders/claimed?limit=20"
        );
        if (!cancelled && Array.isArray(list)) setClaimedOrders(list);
      } catch {
        // 拉取失败时等下轮刷新
      }
    };
    loadClaimed();
    const timer = setInterval(loadClaimed, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // WS 收到新订单
  const handleNewOrder = useCallback((data: Record<string, unknown>) => {
    const newOrder: OrderWithLocation = {
      task_id: data.task_id as string,
      order_type: "REALTIME",
      status: "published",
      demander_id: data.demander_id as string,
      demander_name: (data.demander_name as string) ?? null,
      order_no: (data.order_no as string) ?? null,
      remark: (data.remark as string) ?? null,
      car_type: data.car_type as string,
      origin_address: (data.origin_address as string) ?? null,
      duration_hours: (data.duration_hours as number) ?? 0,
      assigned_resource_id: null,
      title: null,
      created_at: data.created_at as string | undefined,
      origin_lat: data.origin_lat as number | undefined,
      origin_lng: data.origin_lng as number | undefined,
      // 应急服务单字段（普通陪驾单为空）
      service_type: (data.service_type as string) ?? null,
      service_name: (data.service_name as string) ?? null,
      service_item: (data.service_item as string) ?? null,
      service_quantity: (data.service_quantity as number) ?? null,
      service_amount: (data.service_amount as number) ?? null,
    };
    setPendingOrders((prev) => [newOrder, ...prev]);
    // 已通过轮询见过该单时不再重复提示
    if (!knownIdsRef.current.has(newOrder.task_id)) {
      knownIdsRef.current.add(newOrder.task_id);
      announceNewOrders([newOrder]);
    }
  }, [announceNewOrders]);

  useWsEvent("task.published", handleNewOrder);

  // WS 收到被抢通知
  useWsEvent("task.claimed", (data) => {
    const taskId = data.task_id as string;
    useOrderRealtimeStore.getState().markClaimed(taskId);
  });

  const handleClaim = async (taskId: string) => {
    setClaiming(taskId);
    setError("");
    // 提前取出订单坐标：抢单成功后要从大厅移除并弹导航
    const target = pendingOrders.find((o) => o.task_id === taskId);
    try {
      await apiClient.post(`/escort/orders/${taskId}/claim`, {
        coach_id: user?.user_id,
      });
      playSuccessTone();
      speak("抢单成功");
      setPendingOrders((prev) => prev.filter((o) => o.task_id !== taskId));
      if (target?.origin_lat != null && target?.origin_lng != null) {
        // 陪驾单抢单成功即弹出导航，从当前位置导航到客户上车点
        setNavTarget({
          taskId,
          lat: target.origin_lat,
          lng: target.origin_lng,
          address: target.origin_address ?? null,
        });
      } else {
        router.push(`/escort/coach/orders/${taskId}`);
      }
    } catch (e: any) {
      setError(e.message || "抢单失败");
      useOrderRealtimeStore.getState().markClaimed(taskId);
    } finally {
      setClaiming(null);
    }
  };

  const visibleOrders = pendingOrders.filter((o) => !claimedOrderIds.has(o.task_id));

  /** 订单上车点距司机的直线距离（公里）；未定位或订单无坐标时返回 null。 */
  const distanceTo = (order: OrderWithLocation): number | null => {
    if (!driverPos || order.origin_lat == null || order.origin_lng == null) {
      return null;
    }
    return distanceKm(driverPos, {
      lat: order.origin_lat,
      lng: order.origin_lng,
    });
  };

  // 地图标记点：待抢订单（标注距离）+ 司机当前位置（绿色标记）
  const mapPoints = visibleOrders
    .filter((o) => o.origin_lat != null && o.origin_lng != null)
    .map((o) => {
      const distance = distanceTo(o);
      return {
        id: o.task_id,
        lat: o.origin_lat!,
        lng: o.origin_lng!,
        label: `${orderTypeName(o)} · ${formatOrderDetail(o)}${
          distance != null ? ` · ${distance.toFixed(1)}km` : ""
        }`,
      };
    });

  return (
    <div className="app-shell">
      <div className="app-container">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">司机工作台</p>
            <h1 className="mt-1 text-2xl font-bold">接单大厅</h1>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full text-gray-600"
              onClick={() => {
                const next = !soundOn;
                setSoundOn(next);
                setSoundEnabled(next);
                if (next) playAlertTone();
              }}
            >
              {soundOn ? "提示音开" : "提示音关"}
            </Button>
            <Button
              variant={mapMode ? "default" : "outline"}
              size="sm"
              className="rounded-full"
              onClick={() => setMapMode(!mapMode)}
            >
              {mapMode ? "列表" : "地图"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="rounded-full text-gray-600"
              onClick={() => router.push("/dashboard")}
            >
              返回
            </Button>
          </div>
        </div>

        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-500">{error}</p>
        )}

        {/* 司机当前位置 */}
        <div className="surface flex items-center gap-2.5 px-3.5 py-2.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
          </span>
          <p className="min-w-0 truncate text-xs text-gray-600">
            我的位置：
            {driverAddress
              ? driverAddress
              : driverPos
                ? `已定位（${driverPos.lat.toFixed(4)}, ${driverPos.lng.toFixed(4)}）`
                : "定位中..."}
          </p>
        </div>

        {/* 新订单弹窗提示 */}
        {orderToast && (
          <div className="fixed left-1/2 top-4 z-50 w-[92%] max-w-sm -translate-x-1/2 rounded-2xl border border-amber-300 bg-white p-4 shadow-lift">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-amber-600">
                  {orderToast.count > 1
                    ? `有 ${orderToast.count} 个新订单`
                    : "新订单"}
                </p>
                <p className="mt-1 truncate text-sm font-medium text-gray-800">
                  {orderTypeName(orderToast.order)} ·{" "}
                  {orderToast.order.origin_address || "地点未提供"}
                </p>
                <p className="mt-0.5 text-sm text-gray-500">
                  {formatOrderDetail(orderToast.order)} ·{" "}
                  {formatOrderAmount(orderToast.order)}
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭提示"
                className="text-lg leading-none text-gray-400"
                onClick={() => setOrderToast(null)}
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* 地图模式 */}
        {mapMode && (
          <div className="space-y-2">
            <MapView
              points={mapPoints}
              center={driverPos ?? undefined}
              self={driverPos ?? undefined}
              className="w-full h-96 rounded-2xl"
              onPointClick={(taskId) => handleClaim(taskId)}
            />
            <p className="text-xs text-gray-400 text-center">
              青色为待抢订单，绿色为我的位置；点击订单标记可快速抢单
            </p>
          </div>
        )}

        {/* 列表模式 */}
        {!mapMode && visibleOrders.length === 0 && (
          <div className="surface flex flex-col items-center gap-2 px-4 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
            </span>
            <p className="text-sm font-medium text-gray-700">暂无待接订单</p>
            <p className="text-xs text-gray-400">新订单会通过弹窗与语音提醒推送</p>
          </div>
        )}

        {!mapMode && (
          <div className="space-y-3">
            {visibleOrders.map((order) => {
              const distance = distanceTo(order);
              return (
              <div key={order.task_id} className="surface animate-fade-up space-y-3 p-4">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="text-[11px] text-gray-400">
                    订单 {formatOrderNo(order.order_no, order.task_id)}
                  </span>
                  <span className="shrink-0 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white">
                    {orderTypeName(order)}
                  </span>
                </div>
                <p className="text-sm font-medium text-gray-800">
                  {isServiceOrder(order) ? "服务地点" : "起点"}：
                  {order.origin_address ||
                    (order.origin_lat != null && order.origin_lng != null
                      ? `${order.origin_lat.toFixed(4)}, ${order.origin_lng.toFixed(4)}`
                      : "未提供")}
                </p>
                {order.remark && (
                  <p className="text-sm text-gray-600">
                    备注：{order.remark}
                  </p>
                )}
                <div className="flex justify-between text-sm text-gray-600">
                  <span>{formatOrderDetail(order)}</span>
                  <span>预估：{formatOrderAmount(order)}</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-500">
                  <span>距我</span>
                  <span className="text-sm font-bold text-primary">
                    {distance != null
                      ? `${distance.toFixed(1)} km`
                      : driverPos
                        ? "距离未知"
                        : "定位中..."}
                  </span>
                </div>
                <div className="flex justify-between gap-3 text-xs text-gray-500">
                  <span>
                    {order.created_at
                      ? `下单时间：${new Date(order.created_at).toLocaleTimeString("zh-CN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}`
                      : "下单时间：—"}
                  </span>
                  <span className="truncate">
                    客户：{order.demander_name || "未命名客户"}
                  </span>
                </div>
                <Button
                  className="w-full"
                  onClick={() => handleClaim(order.task_id)}
                  disabled={claiming === order.task_id}
                >
                  {claiming === order.task_id ? "抢单中..." : "立即抢单"}
                </Button>
              </div>
              );
            })}
          </div>
        )}

        {/* 已抢订单：区分「我抢的」与「被他人抢走」 */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold text-gray-800">已抢订单</h2>
            <span className="text-[11px] text-gray-400">最近 24 小时</span>
          </div>
          {claimedOrders.length === 0 ? (
            <p className="px-1 text-sm text-gray-400">暂无已抢订单</p>
          ) : (
            claimedOrders.map((order) => {
              const claimedAt = order.claimed_at || order.created_at;
              return (
                <div
                  key={order.task_id}
                  className={`surface space-y-1 p-3.5 ${
                    order.claimed_by_me
                      ? "cursor-pointer transition hover:shadow-lift"
                      : "opacity-75"
                  }`}
                  onClick={() => {
                    if (order.claimed_by_me) {
                      router.push(`/escort/coach/orders/${order.task_id}`);
                    }
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-gray-400">
                      {formatOrderNo(order.order_no, order.task_id)}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        order.claimed_by_me
                          ? "bg-green-100 text-green-700"
                          : "bg-gray-100 text-gray-500"
                      }`}
                    >
                      {order.claimed_by_me
                        ? "我抢的"
                        : `被${order.assigned_resource_name || "其他司机"}抢走`}
                    </span>
                  </div>
                  <p className="text-sm">
                    <span className="font-medium text-gray-800">
                      {orderTypeName(order)}
                    </span>{" "}
                    · {formatOrderDetail(order)} · {formatOrderAmount(order)}
                  </p>
                  <p className="text-xs text-gray-400">
                    {claimedAt
                      ? `抢单时间：${new Date(claimedAt).toLocaleString("zh-CN")}`
                      : "—"}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 抢单成功：弹出实时导航（当前位置 → 客户上车点） */}
      {navTarget && (
        <NavigationDialog
          destination={{
            lat: navTarget.lat,
            lng: navTarget.lng,
            address: navTarget.address,
          }}
          onClose={() => setNavTarget(null)}
          onViewOrder={() => router.push(`/escort/coach/orders/${navTarget.taskId}`)}
        />
      )}
    </div>
  );
}