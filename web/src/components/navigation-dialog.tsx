"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { loadAmapSDK } from "@/components/map-view";

interface NavigationDestination {
  lat: number;
  lng: number;
  address?: string | null;
}

interface NavigationDialogProps {
  /** 目的地：客户指定的上车点。 */
  destination: NavigationDestination;
  onClose: () => void;
  /** 关闭导航后查看订单详情（可选）。 */
  onViewOrder?: () => void;
}

/** 高德路线距离（米）→ 展示文案。 */
function formatDistance(meters: number): string {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} 公里` : `${Math.round(meters)} 米`;
}

/** 高德路线耗时（秒）→ 展示文案。 */
function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `约 ${minutes} 分钟`;
  return `约 ${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分钟`;
}

/** 高德路线中的单个路段（用于逐向语音播报）。 */
interface RouteStep {
  instruction: string;
  distance: number;
  path: { lat: number; lng: number }[];
}

/** 高德路径点（LngLat 对象或 [lng, lat] 数组）→ 统一坐标。 */
function pointOf(raw: any): { lat: number; lng: number } | null {
  if (!raw) return null;
  if (Array.isArray(raw)) return { lng: Number(raw[0]), lat: Number(raw[1]) };
  const lng =
    typeof raw.getLng === "function" ? raw.getLng() : Number(raw.lng ?? raw.LNG);
  const lat =
    typeof raw.getLat === "function" ? raw.getLat() : Number(raw.lat ?? raw.LAT);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
  return { lat, lng };
}

/** 直线距离（公里），用于判断是否需要重新规划路线。 */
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

/**
 * 抢单成功后的实时导航弹层：从司机当前位置驾车导航到客户上车点。
 *
 * - 用浏览器定位获取司机当前位置，并持续 watchPosition 更新「我的位置」标记
 * - 用高德 Driving 规划驾车路线，司机移动超过 50 米或距上次规划超过 30 秒时自动重算
 * - 按路段做逐向中文语音播报（进入新路段播报转向提示，临近目的地提示到达）
 * - 定位失败时仍展示地图与目的地，并提供高德地图外部导航兜底
 */
export function NavigationDialog({
  destination,
  onClose,
  onViewOrder,
}: NavigationDialogProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const drivingRef = useRef<any>(null);
  const selfMarkerRef = useRef<any>(null);
  const watchIdRef = useRef<number | null>(null);
  const lastSearchRef = useRef<{ at: number; lat: number; lng: number } | null>(null);
  const hasRouteRef = useRef(false);
  // 逐向语音播报：当前路段、已播报内容与开关
  const routeStepsRef = useRef<RouteStep[]>([]);
  const currentStepRef = useRef(-1);
  const startAnnouncedRef = useRef(false);
  const arrivedAnnouncedRef = useRef(false);
  const lastAnnounceRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const voiceOnRef = useRef(true);

  const [locating, setLocating] = useState(true);
  const [distance, setDistance] = useState<number | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [instruction, setInstruction] = useState("");
  const [voiceOn, setVoiceOn] = useState(true);

  const destinationAddress = destination.address || "客户指定上车点";

  // 语音开关默认开启，关闭状态记在本地，避免每次抢单都重新打开
  useEffect(() => {
    if (typeof window === "undefined") return;
    const enabled = window.localStorage.getItem("umcp.nav.voice") !== "off";
    setVoiceOn(enabled);
    voiceOnRef.current = enabled;
  }, []);

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    voiceOnRef.current = next;
    if (typeof window !== "undefined") {
      window.localStorage.setItem("umcp.nav.voice", next ? "on" : "off");
      if (!next) window.speechSynthesis?.cancel();
    }
  };

  /** 播报一段导航提示；同一句话 45 秒内不重复，避免路线重算时反复播报。 */
  const announce = (text: string) => {
    if (!text || !voiceOnRef.current) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const now = Date.now();
    const last = lastAnnounceRef.current;
    if (last.text === text && now - last.at < 45000) return;
    lastAnnounceRef.current = { text, at: now };
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "zh-CN";
      utterance.rate = 1.05;
      utterance.volume = 0.95;
      window.speechSynthesis.speak(utterance);
    } catch {
      // 浏览器不支持时静默忽略
    }
  };

  useEffect(() => {
    let cancelled = false;

    const searchRoute = (lat: number, lng: number) => {
      const driving = drivingRef.current;
      const AMap = window.AMap;
      if (!driving || !AMap) return;
      const last = lastSearchRef.current;
      // 位置变化不大且刚规划过时跳过，避免频繁请求
      const movedKm = last ? distanceKm(last, { lat, lng }) : Number.POSITIVE_INFINITY;
      const elapsed = last ? Date.now() - last.at : Number.POSITIVE_INFINITY;
      if (last && movedKm < 0.05 && elapsed < 30000) return;
      lastSearchRef.current = { at: Date.now(), lat, lng };

      driving.search(
        [lng, lat],
        [destination.lng, destination.lat],
        (status: string, result: any) => {
          if (cancelled) return;
          if (status === "complete" && result?.routes?.length) {
            const route = result.routes[0];
            hasRouteRef.current = true;
            setDistance(route.distance ?? null);
            setDuration(route.time ?? null);
            setError("");
            // 解析路段：用于随位置变化做逐向语音提示
            const steps: any[] = Array.isArray(route.steps) ? route.steps : [];
            routeStepsRef.current = steps.map((step) => ({
              instruction: String(step.instruction || step.assistant_action || "").trim(),
              distance: Number(step.distance || 0),
              path: (Array.isArray(step.path) ? step.path : [])
                .map(pointOf)
                .filter((p: { lat: number; lng: number } | null): p is { lat: number; lng: number } => p !== null),
            }));
            currentStepRef.current = -1;
            if (!startAnnouncedRef.current) {
              startAnnouncedRef.current = true;
              announce(
                `开始导航，全程${formatDistance(route.distance || 0)}，预计${formatDuration(
                  route.time || 0
                )}`
              );
            }
          } else if (!hasRouteRef.current) {
            setError("路线规划失败，可点击下方「用高德地图导航」");
          }
        }
      );
    };

    /** 按当前位置定位所在路段：进入新路段时播报提示，临近目的地提示到达。 */
    const updateProgress = (lat: number, lng: number) => {
      const steps = routeStepsRef.current;
      if (steps.length > 0) {
        let bestIndex = -1;
        let bestKm = Number.POSITIVE_INFINITY;
        steps.forEach((step, index) => {
          if (step.path.length === 0) return;
          // 路段路径点较多时抽样计算，控制移动端计算量
          const stride = Math.max(1, Math.floor(step.path.length / 30));
          for (let i = 0; i < step.path.length; i += stride) {
            const d = distanceKm({ lat, lng }, step.path[i]);
            if (d < bestKm) {
              bestKm = d;
              bestIndex = index;
            }
          }
        });
        if (bestIndex >= 0 && bestIndex > currentStepRef.current) {
          currentStepRef.current = bestIndex;
          const step = steps[bestIndex];
          setInstruction(step.instruction);
          // 距该路段 80 米内才播报，避免司机偏离路线时误报
          if (bestKm < 0.08 && step.instruction) {
            announce(step.instruction);
          }
        }
      }
      const remainKm = distanceKm({ lat, lng }, destination);
      if (remainKm < 0.05 && !arrivedAnnouncedRef.current) {
        arrivedAnnouncedRef.current = true;
        announce("已到达目的地附近，导航结束");
      }
    };

    const updateSelf = (lat: number, lng: number) => {
      const AMap = window.AMap;
      const map = mapRef.current;
      if (!AMap || !map) return;
      if (selfMarkerRef.current) {
        selfMarkerRef.current.setPosition([lng, lat]);
      } else {
        selfMarkerRef.current = new AMap.Marker({
          position: [lng, lat],
          map,
          zIndex: 200,
          title: "我的位置",
          label: {
            content:
              '<div style="background:#16a34a;color:#fff;padding:2px 6px;border-radius:4px;font-size:12px;white-space:nowrap">我的位置</div>',
            direction: "top",
            offset: new AMap.Pixel(0, -4),
          },
        });
      }
      updateProgress(lat, lng);
      searchRoute(lat, lng);
    };

    const startWatch = () => {
      if (!navigator.geolocation) return;
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          if (cancelled) return;
          updateSelf(pos.coords.latitude, pos.coords.longitude);
        },
        () => {},
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
      );
    };

    const locateOnce = () => {
      if (!navigator.geolocation) {
        setLocating(false);
        setError("当前设备不支持定位，可点击下方「用高德地图导航」");
        startWatch();
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          setLocating(false);
          updateSelf(pos.coords.latitude, pos.coords.longitude);
          startWatch();
        },
        () => {
          if (cancelled) return;
          setLocating(false);
          setError("定位失败，请允许浏览器定位权限后重试，或使用高德地图导航");
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
      );
    };

    const boot = async () => {
      try {
        await loadAmapSDK();
      } catch {
        if (!cancelled) {
          setLocating(false);
          setError("地图加载失败，请检查网络或地图配置");
        }
        return;
      }
      if (cancelled || !containerRef.current) return;

      const AMap = window.AMap;
      const map = new AMap.Map(containerRef.current, {
        zoom: 15,
        center: [destination.lng, destination.lat],
      });
      mapRef.current = map;

      // 目的地标记
      new AMap.Marker({
        position: [destination.lng, destination.lat],
        map,
        zIndex: 150,
        title: destinationAddress,
        label: {
          content: `<div style="background:#1677ff;color:#fff;padding:2px 6px;border-radius:4px;font-size:12px;white-space:nowrap">上车点</div>`,
          direction: "top",
          offset: new AMap.Pixel(0, -4),
        },
      });

      // Driving 插件按需加载，避免影响未使用导航的页面
      await new Promise<void>((resolve) => {
        AMap.plugin("AMap.Driving", () => resolve());
      });
      if (cancelled) return;

      const options: Record<string, unknown> = {
        map,
        autoFitView: true,
        hideMarkers: false,
      };
      if (AMap.DrivingPolicy?.LEAST_TIME !== undefined) {
        options.policy = AMap.DrivingPolicy.LEAST_TIME;
      }
      drivingRef.current = new AMap.Driving(options);

      locateOnce();
    };

    boot();

    return () => {
      cancelled = true;
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      drivingRef.current?.clear?.();
      drivingRef.current = null;
      selfMarkerRef.current = null;
      lastSearchRef.current = null;
      hasRouteRef.current = false;
      routeStepsRef.current = [];
      currentStepRef.current = -1;
      arrivedAnnouncedRef.current = false;
      // 关闭导航时立即停止语音播报
      window.speechSynthesis?.cancel();
      if (mapRef.current) {
        mapRef.current.destroy();
        mapRef.current = null;
      }
    };
    // 目的地由抢单结果决定，弹层重建时才需要重新初始化地图
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination.lat, destination.lng]);

  // 高德地图外部导航（未安装高德时打开网页版）
  const externalNavUrl = `https://uri.amap.com/navigation?to=${destination.lng},${destination.lat},${encodeURIComponent(
    destinationAddress
  )}&mode=car&coordinate=gaode&callnative=1&src=umcp`;

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-white"
      role="dialog"
      aria-modal="true"
      aria-label="导航到上车点"
    >
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs text-gray-500">导航到上车点</p>
          <h2 className="mt-0.5 truncate text-base font-semibold">{destinationAddress}</h2>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={toggleVoice}
            aria-pressed={voiceOn}
          >
            {voiceOn ? "语音开" : "语音关"}
          </Button>
          <Button variant="ghost" size="sm" className="shrink-0" onClick={onClose}>
            关闭
          </Button>
        </div>
      </header>

      <div ref={containerRef} className="min-h-0 flex-1 bg-gray-100" />

      <div className="space-y-3 border-t bg-white px-4 py-4">
        {locating && !error && (
          <p className="text-sm text-gray-500">正在定位当前位置并规划路线...</p>
        )}
        {instruction && !error && (
          <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-800">
            下一步：{instruction}
          </p>
        )}
        {!locating && distance !== null && duration !== null && !error && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500">距上车点</span>
            <span className="font-semibold text-gray-900">
              {formatDistance(distance)} · {formatDuration(duration)}
            </span>
          </div>
        )}
        {error && <p className="text-sm text-red-500">{error}</p>}

        <div className="flex gap-2">
          <a
            href={externalNavUrl}
            target="_blank"
            rel="noreferrer"
            className="flex-1"
          >
            <Button variant="outline" className="w-full">
              用高德地图导航
            </Button>
          </a>
          {onViewOrder && (
            <Button className="flex-1" onClick={onViewOrder}>
              查看订单
            </Button>
          )}
        </div>
        <p className="text-center text-xs text-gray-400">
          已允许定位权限后，路线与路口语音提示会自动更新
        </p>
      </div>
    </div>
  );
}
