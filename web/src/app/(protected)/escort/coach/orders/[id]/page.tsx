"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuthStore } from "@/lib/auth-store";
import { useOrder, useReviews, useInvalidateOrder } from "@/hooks/use-orders";
import { useDeal, useConfirmDeal, useRejectDeal } from "@/hooks/use-scheduled";
import { useSendFriendRequest } from "@/hooks/use-friends";
import { useCreateConversation } from "@/hooks/use-messages";
import { useWsEvent } from "@/hooks/use-ws-events";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { NavigationDialog } from "@/components/navigation-dialog";
import { CallLink } from "@/components/call-link";
import { ReviewForm } from "@/components/review-form";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { playSuccessTone, speak } from "@/lib/notification-sound";
import type { OrderStatus } from "@/types/escort";
import { formatOrderAmount, formatOrderSpec, orderTypeName } from "@/types/escort";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "/api/v1";

export default function CoachOrderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuthStore();
  const taskId = params.id as string;
  const { data: order, isLoading } = useOrder(taskId);
  const { data: reviews } = useReviews(taskId);
  const invalidate = useInvalidateOrder(taskId);
  const [actionLoading, setActionLoading] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [showReject, setShowReject] = useState(false);
  const [showNav, setShowNav] = useState(false);

  const dealId = order?.deal_id ?? undefined;
  const { data: deal } = useDeal(dealId);
  const confirmDeal = useConfirmDeal();
  const rejectDeal = useRejectDeal();
  const sendFriendRequest = useSendFriendRequest();

  // 站内信：与下单客户沟通（会话已存在则直接复用）
  const createConversation = useCreateConversation();
  const handleMessageDemander = () => {
    if (!order?.demander_id) return;
    createConversation.mutate(
      { peerUserId: order.demander_id, taskId },
      { onSuccess: (res) => router.push(`/messages/${res.conversation_id}`) }
    );
  };

  useWsEvent("task.completed", () => invalidate());
  useWsEvent("task.cancelled", () => invalidate());
  useWsEvent("deal.confirmed", () => invalidate());
  useWsEvent("deal.rejected", () => invalidate());
  useWsEvent("payment.paid", () => invalidate());

  const hasReviewed = reviews?.some((r) => r.reviewer_id === user?.user_id);
  const isScheduled = order?.order_type === "SCHEDULED";

  const handleArrive = async () => {
    setActionLoading(true);
    try {
      await apiClient.post(`/escort/orders/${taskId}/arrive`, {
        coach_id: user?.user_id,
        lat: 39.9,
        lng: 116.4,
      });
      invalidate();
      speak("已到达指定地点");
    } finally {
      setActionLoading(false);
    }
  };

  const handleCheckIn = async () => {
    setActionLoading(true);
    try {
      await apiClient.post(`/escort/orders/${taskId}/check-in`, {
        coach_id: user?.user_id,
        lat: 39.9,
        lng: 116.4,
      });
      invalidate();
      playSuccessTone();
      speak("订单已开始");
      // 开始订单成功后进入服务计时页
      router.push(`/escort/coach/orders/${taskId}/service`);
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!dealId || !user?.user_id) return;
    setActionLoading(true);
    try {
      await confirmDeal.mutateAsync({ dealId, coachId: user.user_id });
      invalidate();
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!dealId || !user?.user_id) return;
    setActionLoading(true);
    try {
      await rejectDeal.mutateAsync({
        dealId,
        coachId: user.user_id,
        reason: rejectReason,
      });
      invalidate();
    } finally {
      setActionLoading(false);
      setShowReject(false);
    }
  };

  // 后付费：客户扫码付款后，由司机确认收款并结算
  const queryClient = useQueryClient();
  const [confirmingPay, setConfirmingPay] = useState(false);
  const [payError, setPayError] = useState("");
  const paymentQrFullUrl = user?.payment_qr_url
    ? `${API_BASE_URL.replace("/api/v1", "")}${user.payment_qr_url}`
    : null;

  const handleConfirmReceived = async () => {
    if (!window.confirm("确认已收到客户付款？确认后本单将结算并计入收入。")) return;
    setConfirmingPay(true);
    setPayError("");
    try {
      await apiClient.post(`/escort/orders/${taskId}/confirm`, {});
      invalidate();
      queryClient.invalidateQueries({ queryKey: ["coach-balance", user?.user_id] });
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "确认收款失败，请重试");
    } finally {
      setConfirmingPay(false);
    }
  };

  if (isLoading) return <div className="p-4">加载中...</div>;
  if (!order) return <div className="p-4">订单不存在</div>;

  return (
    <div className="app-shell">
      <div className="app-container">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold">订单详情</h1>
            <OrderStatusBadge
              status={order.status as OrderStatus}
              awaitingPayment={
                order.status === "completed" && !order.customer_confirmed_at
              }
            />
          </div>
          <Button variant="ghost" onClick={() => router.push("/escort/coach/orders")}>返回</Button>
        </div>

        <div className="bg-white rounded-lg border p-4 space-y-2">
          <div className="flex justify-between">
            <span className="text-gray-500">订单类型</span>
            <span className="font-medium">{orderTypeName(order)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">服务方式</span>
            <span>{isScheduled ? "预约单" : "实时单"}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="shrink-0 text-gray-500">客户</span>
            <span className="flex flex-wrap items-center justify-end gap-2">
              <span>{order.demander_name || "未命名客户"}</span>
              {order.demander_phone && <CallLink phone={order.demander_phone} />}
              <Button
                size="sm"
                variant="outline"
                onClick={handleMessageDemander}
                disabled={createConversation.isPending}
              >
                发消息
              </Button>
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-gray-500">订单内容</span>
            <span>{formatOrderSpec(order)}</span>
          </div>
          {order.remark && (
            <div className="flex justify-between gap-4">
              <span className="shrink-0 text-gray-500">备注</span>
              <span className="break-all text-right">{order.remark}</span>
            </div>
          )}
          {isScheduled && order.scheduled_at && (
            <div className="flex justify-between">
              <span className="text-gray-500">预约时间</span>
              <span>{new Date(order.scheduled_at).toLocaleString("zh-CN")}</span>
            </div>
          )}
          {deal && (
            <div className="flex justify-between">
              <span className="text-gray-500">交易状态</span>
              <span className="text-sm">{deal.status}</span>
            </div>
          )}
        </div>

        {/* 服务已完成：按客户支付状态区分展示 */}
        {order.status === "completed" &&
          (order.customer_confirmed_at ? (
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-center space-y-1">
              <p className="font-medium text-green-800">客户已支付，订单已完成</p>
              {order.settled_amount != null && (
                <p className="text-sm text-green-700">
                  结算金额：¥{order.settled_amount.toFixed(2)}
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-orange-200 bg-orange-50 p-4 space-y-3">
              <div className="text-center space-y-1">
                <p className="font-medium text-orange-800">服务已完成，请向客户收款</p>
                <p className="text-2xl font-bold text-orange-900">
                  {formatOrderAmount(order)}
                </p>
                <p className="text-sm text-orange-600">
                  请客户扫描下方收款码付款，收到款项后点击「确认已收款」。
                </p>
              </div>
              {paymentQrFullUrl ? (
                <img
                  src={paymentQrFullUrl}
                  alt="我的收款码"
                  className="mx-auto h-56 w-56 rounded-lg border bg-white object-contain"
                />
              ) : (
                <div className="space-y-2 rounded-md bg-white p-3 text-center">
                  <p className="text-sm text-gray-600">您还没有上传收款码</p>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={() => router.push("/profile")}
                  >
                    去个人中心上传收款码
                  </Button>
                </div>
              )}
              {payError && <p className="text-sm text-red-500">{payError}</p>}
              <Button
                className="w-full"
                onClick={handleConfirmReceived}
                disabled={confirmingPay}
              >
                {confirmingPay ? "确认中..." : "确认已收款"}
              </Button>
            </div>
          ))}

        {/* 预约单：待确认（deal pending + 已支付） */}
        {isScheduled && deal?.status === "pending" && (
          <div className="space-y-3">
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <p className="text-yellow-800 text-sm">客户已选择您，请确认是否接单。</p>
            </div>
            {!showReject ? (
              <div className="flex gap-2">
                <Button
                  className="flex-1"
                  onClick={handleConfirm}
                  disabled={actionLoading}
                >
                  {actionLoading ? "确认中..." : "确认接单"}
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => setShowReject(true)}
                  disabled={actionLoading}
                >
                  拒绝
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <textarea
                  className="w-full rounded-md border border-gray-300 p-2 text-sm"
                  placeholder="拒绝原因..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  rows={2}
                />
                <div className="flex gap-2">
                  <Button
                    variant="destructive"
                    className="flex-1"
                    onClick={handleReject}
                    disabled={actionLoading}
                  >
                    {actionLoading ? "提交中..." : "确认拒绝"}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => setShowReject(false)}
                    disabled={actionLoading}
                  >
                    取消
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 履约操作：到达指定地点 → 开始订单（预约单需司机已确认接单） */}
        {(order.status === "assigned" || order.status === "arrived") &&
          (!isScheduled || deal?.status === "active") && (
            <div className="space-y-2">
              {order.status === "arrived" && (
                <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-center text-sm text-sky-800">
                  已到达指定地点
                  {order.arrived_at
                    ? ` · ${new Date(order.arrived_at).toLocaleString("zh-CN")}`
                    : ""}
                </div>
              )}
              {/* 重新打开导航：当前位置 → 客户上车点 */}
              {order.origin_lat != null && order.origin_lng != null && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => setShowNav(true)}
                >
                  导航到上车点
                </Button>
              )}
              {order.status === "assigned" && (
                <Button className="w-full" onClick={handleArrive} disabled={actionLoading}>
                  {actionLoading ? "提交中..." : "我已到达"}
                </Button>
              )}
              <Button
                className="w-full"
                variant={order.status === "arrived" ? "default" : "outline"}
                onClick={handleCheckIn}
                disabled={actionLoading}
              >
                {actionLoading ? "开始订单中..." : "开始订单"}
              </Button>
            </div>
          )}
        {order.status === "in_progress" && (
          <Button
            className="w-full"
            onClick={() => router.push(`/escort/coach/orders/${taskId}/service`)}
          >
            进入服务计时
          </Button>
        )}

        {/* 已完成：查看结算单 */}
        {order.status === "completed" && (
          <Button
            variant="outline"
            className="w-full"
            onClick={() => router.push(`/escort/coach/orders/${taskId}/settlement`)}
          >
            查看结算单
          </Button>
        )}

        {/* 已取消状态 */}
        {order.status === "cancelled" && (
          <div className="bg-gray-100 border border-gray-300 rounded-lg p-4 text-center">
            <p className="text-gray-700">订单已取消</p>
          </div>
        )}

        {/* 评价 */}
        {order.status === "completed" && !hasReviewed && user && (
          <div className="bg-white rounded-lg border p-4">
            <ReviewForm
              taskId={taskId}
              reviewerId={user.user_id}
              reviewerRole="COACH"
              onSubmitted={invalidate}
            />
          </div>
        )}
        {order.status === "completed" && hasReviewed && (
          <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-center">
            <p className="text-green-800">已评价</p>
          </div>
        )}

        {/* 加好友按钮（订单完成后向学员发送好友请求） */}
        {order.status === "completed" && order.demander_id && (
          <Button
            variant="outline"
            className="w-full"
            onClick={() =>
              sendFriendRequest.mutate({
                toUserId: order.demander_id,
                message: "服务很好，加个好友",
              })
            }
            disabled={sendFriendRequest.isPending}
          >
            {sendFriendRequest.isPending ? "发送中..." : "加好友"}
          </Button>
        )}
      </div>

      {/* 导航弹层：司机当前位置 → 客户上车点 */}
      {showNav && order.origin_lat != null && order.origin_lng != null && (
        <NavigationDialog
          destination={{
            lat: order.origin_lat,
            lng: order.origin_lng,
            address: order.origin_address,
          }}
          onClose={() => setShowNav(false)}
        />
      )}
    </div>
  );
}
