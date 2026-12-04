"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useRules, useUpdateRule } from "@/hooks/use-rules";
import { useAuthStore } from "@/lib/auth-store";
import { Button } from "@/components/ui/button";
import { RuleEditDialog } from "@/components/rule-edit-dialog";
import { RuleHistoryDrawer } from "@/components/rule-history-drawer";
import {
  CATEGORY_LABELS,
  RULE_META,
  formatRuleValue,
} from "@/lib/rule-meta";
import type { RuleItem } from "@/types/admin";

/** 服务目录规则不在此页编辑（由「服务类型管理」维护）。 */
const HIDDEN_KEYS = new Set([
  "escort.service.catalog",
  // 已停用的车型计价规则（历史数据，保留但不再生效）
  "escort.pricing.car_type_hourly",
  "escort.pricing.default_hourly_rate",
]);

export default function AdminRulesPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const { data: rules, isLoading } = useRules();
  const updateRule = useUpdateRule();
  const [filterCategory, setFilterCategory] = useState<string>("");
  const [editRule, setEditRule] = useState<RuleItem | null>(null);
  const [historyKey, setHistoryKey] = useState<string | null>(null);

  // admin 角色校验
  if (user && !user.roles?.includes("admin")) {
    return <div className="p-4">权限不足</div>;
  }

  if (isLoading) return <div className="p-4">加载中...</div>;

  const visibleRules = (rules ?? []).filter((r) => !HIDDEN_KEYS.has(r.rule_key));

  // 按 category 分组
  const grouped: Record<string, RuleItem[]> = {};
  for (const rule of visibleRules) {
    const cat = rule.category || "default";
    if (filterCategory && cat !== filterCategory) continue;
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(rule);
  }

  const categories = Array.from(new Set(visibleRules.map((r) => r.category || "default")));

  return (
    <div className="app-shell">
      <div className="mx-auto w-full max-w-4xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold">业务规则配置</h1>
            <p className="mt-1 text-xs text-gray-500">
              这里控制派单、取消、计价与支付的行为参数，改完立即生效，无需重启服务。
            </p>
          </div>
          <Button variant="ghost" onClick={() => router.push("/dashboard")}>返回</Button>
        </div>

        {/* 分类筛选 */}
        <div className="flex gap-2 flex-wrap">
          <Button
            variant={filterCategory === "" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilterCategory("")}
          >
            全部
          </Button>
          {categories.map((cat) => (
            <Button
              key={cat}
              variant={filterCategory === cat ? "default" : "outline"}
              size="sm"
              onClick={() => setFilterCategory(cat)}
            >
              {CATEGORY_LABELS[cat] ?? cat}
            </Button>
          ))}
        </div>

        {/* 规则列表（按分类分组） */}
        {Object.entries(grouped).map(([cat, catRules]) => (
          <div key={cat} className="space-y-2">
            <h2 className="text-sm font-medium text-gray-600">
              {CATEGORY_LABELS[cat] ?? cat}
            </h2>
            <div className="space-y-2">
              {catRules.map((rule) => {
                const meta = RULE_META[rule.rule_key];
                return (
                  <div
                    key={rule.rule_key}
                    className="bg-white rounded-lg border p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-gray-900">
                          {meta?.label ?? rule.rule_key}
                        </span>
                        {rule.is_default && (
                          <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded">
                            默认值
                          </span>
                        )}
                      </div>
                      {meta?.hint && (
                        <p className="text-xs leading-5 text-gray-500">{meta.hint}</p>
                      )}
                      <div className="text-xs text-gray-400">
                        <span className="font-mono">{rule.rule_key}</span>
                        {" · "}第 {rule.version} 版
                        {" · "}
                        {rule.updated_at
                          ? new Date(rule.updated_at).toLocaleString("zh-CN")
                          : "未修改"}
                        {rule.updated_by && ` · ${rule.updated_by}`}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-medium">
                        {formatRuleValue(rule.rule_key, rule.rule_value)}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditRule(rule)}
                      >
                        编辑
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setHistoryKey(rule.rule_key)}
                      >
                        历史
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <RuleEditDialog
        open={editRule !== null}
        rule={editRule}
        onConfirm={(value, reason) => {
          if (editRule) {
            updateRule.mutate({ ruleKey: editRule.rule_key, value, reason });
            setEditRule(null);
          }
        }}
        onClose={() => setEditRule(null)}
      />
      <RuleHistoryDrawer
        open={historyKey !== null}
        ruleKey={historyKey}
        onClose={() => setHistoryKey(null)}
      />
    </div>
  );
}
