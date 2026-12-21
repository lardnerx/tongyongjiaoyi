/** 统一响应信封（成功）。 */
export interface Envelope<T> {
  code: number;
  data: T | null;
  message: string;
}

/** 统一错误信封。 */
export interface ErrorEnvelope {
  code: number;
  message: string;
  details: unknown | null;
}

/** Token 响应。 */
export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

/** 用户信息。 */
export interface UserInfo {
  user_id: string;
  name: string;
  roles: string[];
  active_role: string | null;
  avatar_url: string | null;
  /** 司机收款码图片（完成订单后向客户出示）。 */
  payment_qr_url?: string | null;
}

/** 头像上传响应。 */
export interface AvatarUploadResponse {
  avatar_url: string;
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

/** 登录请求。 */
export interface LoginRequest {
  credential_type: string;
  token: string;
}

/** 注册请求。 */
export interface RegisterRequest {
  phone: string;
  name: string;
  /** 注册短信验证码（先调 /auth/sms-code 获取） */
  verify_code?: string;
  /** 注册身份：demander（客户/会员）或 supplier（司机） */
  role?: string;
  /** 司机注册资料：真实姓名（role=supplier 时必填） */
  real_name?: string;
  /** 性别：male / female */
  gender?: string;
  /** 出生年月 YYYY-MM */
  birth_month?: string;
  /** 车牌号码 */
  plate_no?: string;
  /** 获得驾驶证年月 YYYY-MM */
  license_issue_month?: string;
  /** 车型（如：丰田卡罗拉） */
  car_model?: string;
  /** 车辆启用时间 YYYY-MM */
  vehicle_use_month?: string;
  /** 服务地区（目前仅支持深圳） */
  region?: string;
  /** 驾驶证照片地址（先调 /auth/driver-docs 上传获取） */
  driving_license_url?: string;
  /** 行驶证照片地址 */
  vehicle_license_url?: string;
  /** 网约车驾驶证照片地址 */
  ride_hailing_license_url?: string;
}

/** 刷新令牌请求。 */
export interface RefreshRequest {
  refresh_token: string;
}

/** 修改密码请求。 */
export interface ChangePasswordRequest {
  old_password: string;
  new_password: string;
}

/** 重置密码请求。 */
export interface ResetPasswordRequest {
  phone: string;
  new_password: string;
}

/** WebSocket 推送消息。 */
export interface WSMessage {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}
