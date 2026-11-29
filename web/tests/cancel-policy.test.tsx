import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { useCancelRules } from "@/hooks/use-cancel-rules";
import { apiClient } from "@/lib/api-client";

vi.mock("@/lib/api-client", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

function createWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
}

describe("useCancelRules", () => {
  beforeEach(() => {
    (apiClient.get as any).mockReset();
  });

  it("应获取取消规则", async () => {
    (apiClient.get as any).mockResolvedValue({
      timeout_seconds: 60,
      expand_after_seconds: 30,
      penalty_tiers: [
        { hours_before: 24, penalty: 0.2 },
        { hours_before: 0, penalty: 2.0 },
      ],
    });
    const { result } = renderHook(() => useCancelRules(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.timeout_seconds).toBe(60);
    expect(result.current.data?.penalty_tiers).toHaveLength(2);
  });

  it("应提供 calculatePenalty 函数", async () => {
    (apiClient.get as any).mockResolvedValue({
      timeout_seconds: 60,
      expand_after_seconds: 30,
      penalty_tiers: [
        { hours_before: 24, penalty: 0.2 },
        { hours_before: 12, penalty: 0.5 },
        { hours_before: 0, penalty: 2.0 },
      ],
    });
    const { result } = renderHook(() => useCancelRules(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.data).toBeDefined());

    const now = new Date("2026-08-03T10:00:00Z");
    // 提前 25 小时 → 命中 hours_before=24 档 → 0.2
    const far = new Date("2026-08-04T11:00:00Z");
    expect(result.current.calculatePenalty(far, now)).toBe(0.2);
    // 提前 1 小时 → 命中 hours_before=0 档 → 2.0
    const near = new Date("2026-08-03T11:00:00Z");
    expect(result.current.calculatePenalty(near, now)).toBe(2.0);
  });

  it("应按订单类别返回超时与接单后罚分", async () => {
    (apiClient.get as any).mockResolvedValue({
      timeout_seconds: 300,
      expand_after_seconds: 30,
      penalty_tiers: [],
      kinds: {
        escort: {
          timeout_seconds: 300,
          expand_after_seconds: 30,
          after_assign_penalty: 0,
        },
        service: {
          timeout_seconds: 600,
          expand_after_seconds: 60,
          after_assign_penalty: 1,
        },
      },
    });
    const { result } = renderHook(() => useCancelRules(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.data).toBeDefined());

    expect(result.current.kindRules("service").timeout_seconds).toBe(600);
    expect(result.current.kindRules("service").after_assign_penalty).toBe(1);
    expect(result.current.kindRules("escort").timeout_seconds).toBe(300);
    expect(result.current.kindRules("escort").after_assign_penalty).toBe(0);
  });

  it("后端未下发 kinds 时应回退顶层字段", async () => {
    (apiClient.get as any).mockResolvedValue({
      timeout_seconds: 120,
      expand_after_seconds: 20,
      penalty_tiers: [],
    });
    const { result } = renderHook(() => useCancelRules(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.data).toBeDefined());

    expect(result.current.kindRules("escort").timeout_seconds).toBe(120);
    expect(result.current.kindRules("escort").expand_after_seconds).toBe(20);
  });
});
