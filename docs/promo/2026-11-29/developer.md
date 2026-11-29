# 城市服务 · 开发者版

> Engineering Overview · UMCP
>
> 七层协议栈 + 插件清单：任务、资源、匹配、交易、信任、智能、治理均为内核能力；新增品类是目录与规则配置，新增行业是插件，而不是复制一套系统。

版本导航：[司机版](driver.md) · [用户版](user.md) · [投资者版](investor.md) · [开发者版](developer.md)

技术栈：Python / FastAPI、Next.js App Router、PostgreSQL、WebSocket、Docker

---

## 一、快速开始

本地开发默认使用内存仓储与 Mock 支付，不依赖外部服务；生产使用 PostgreSQL 与微信支付。

```bash
# 1. 启动数据库（可选，本地内存仓储可跳过）
docker compose -f docker-compose.postgres.yml up -d

# 2. 启动后端（自动加载 .env 与插件目录）
python run_dev.py

# 3. 后端测试
python -m pytest tests -q

# 4. 前端开发
cd web && npm install && npm run dev

# 5. 前端构建
cd web && npm run build
```

> 测试环境使用 `use_in_memory_repositories()` 与 Mock 支付；插件通过 `server.load_plugin("escort_driving")` 加载，会同时注册路由、Worker、规则默认值与准入表达式。

---

## 二、架构：七层内核 + 插件

内核只关心「任务如何被发布、匹配、成交、结算与治理」，行业差异由插件提供字段、目录、路由与 Worker。

| 层 | 职责 |
|---|---|
| L1 | 接入与认证：手机号注册登录、JWT 签发与校验、角色切换（需求方 / 供给方 / 管理员） |
| L2 | 资源抽象：服务者与车辆等资源注册、能力标签（含资质）、可用状态与位置 |
| L3 | 匹配：即时匹配、竞价、定向选择、能力 / 资质 / 信任分过滤器 |
| L4 | 交易：计价、佣金、定金、支付单、退款与结算状态机 |
| L5 | 信任：评价、加权信任分、资质校验、风险权重 |
| L6 | 数据与智能：冷启动、预测与异常检测接口（当前接入 Noop / 默认策略） |
| L7 | 治理与规则：准入表达式、定价上限、仲裁与规则配置中心（支持版本回滚） |

整体链路：

```text
CLIENT（Next.js App Router / TanStack Query / WS）
  ↓ HTTP + WebSocket
TRANSPORT（FastAPI Routers / 统一错误码 / 鉴权依赖）
  ↓
CORE（UMCPServer / 七层编排 / 事件总线）
  ↓
STORAGE（Repository 接口 / 内存 / PostgreSQL）

PLUGIN（escort_driving / plugin.json）
  ├─ DOMAIN：EscortTask · CoachResource · ServiceOffering · CancelPolicy
  ├─ RULES：价目 / 佣金 / 超时 / 取消 / 准入表达式
  └─ EVENTS：task.published · task.claimed · task.cancelled
```

---

## 三、对象模型：四个核心对象，跨行业复用

| 对象 | 职责 | 本项目中关键字段 |
|---|---|---|
| `Task` | 一次需求与履约过程 | `status`、`order_type`、`order_kind`、`structured_fields`（服务、金额、资质、地址等）、`spatio_temporal` |
| `Resource` | 可被调度的服务能力 | `supplier_id`、`capabilities`（certification / skill）、`status`、`current_lat/lng` |
| `Deal` | 一次成交与资金状态 | `task_id`、`supplier_id`、`final_amount`、`metadata.commission / supplier_amount`、状态机 |
| `TrustProfile` | 服务者与需求方的信用 | 三维评分、`overall_score`、评价记录、罚分记录 |

### `structured_fields` 约定

`order_no` · `service_type/name/item/quantity` · `service_amount`（下单锁定）· `required_credentials` · `order_kind` · `claimed_at` · `origin_address`

### 订单类别

`escort`（陪驾）与 `service`（上门/应急）。有 `service_type` 自动归为 service；历史订单按同一规则回退，不需要数据迁移。

### 单一事实源

服务目录在 `services.py`；超时/取消策略在 `cancel_policy.py`；计价在 `pricing.py`。前端不维护价目常量。

---

## 四、主流程：从下单到结算

抢单是唯一的分配入口；签到/签退同步推进 Task 与 Deal 状态；客户确认后完成结算。

1. **创建订单**：`POST /escort/orders`，校验目录、数量与备注，写入 `service_amount`、`required_credentials`、`order_kind`，发布 `task.published`。
2. **抢单准入**：`POST /escort/orders/{id}/claim`，校验越权、资源可用、品类资质与信任分；成功后 `assign_to` 并激活 Deal。
3. **签到**：`POST .../check-in`，记录时间与坐标，Task → `in_progress`，Deal → `in_service`。
4. **签退**：`POST .../check-out`，计算实际时长，Task → `completed`，Deal → `completed`。
5. **确认支付**：`POST .../confirm`，按锁定价结算，写入 `settled_amount`、佣金与分成，重复调用幂等。
6. **评价与信任**：双方评价写入 L5，更新信任分；后续抢单按阈值校验。

补充机制：

- **超时与扩圈**：Worker 周期扫描 published 实时单。陪驾 30 秒扩圈 / 300 秒取消；服务单 60 秒扩圈 / 600 秒取消，阈值按 `order_kind` 读取。
- **并发安全**：抢单按 task_id 串行化，后到请求返回 409；两教练并发抢同一单只有一个成功，已有测试覆盖。
- **通知**：`task.published` 推送给在线供给方，`task.claimed` 通知其他端撤单；前端通过 WebSocket Hook 订阅。

---

## 五、计价与规则

### 下单锁定金额

```python
# plugins/escort_driving/api/orders.py
if service_type:
    task.structured_fields["service_amount"] = service_amount(
        service_type, service_quantity, rule_config
    )
```

### 按品类校验资质

```python
required = _required_credentials(task)
missing = [c for c in required if c not in credentials]
if credential_declared and missing:
    raise PermissionDeniedError(message="未通过准入校验：缺少所需资质")
```

### 结算优先锁定价

```python
# pricing.py
locked = task.structured_fields.get("service_amount")
amount = locked if locked is not None else recalc()
```

### 规则键

| 规则键 | 默认 | 说明 |
|---|---|---|
| `escort.pricing.service_unit_prices` | 目录价 | 服务单价覆盖（按品类） |
| `escort.cancel.realtime.*` | 300 / 30 / 0.0 | 陪驾超时、扩圈、接单后取消罚分 |
| `escort.cancel.service.*` | 600 / 60 / 1.0 | 服务单超时、扩圈、接单后取消罚分 |
| `escort.cancel.scheduled.penalty_tiers` | 24h/12h/4h/0h | 陪驾预约单取消梯度 |
| `escort.commission.rate` | 0.2 | 平台佣金比例 |

> 规则表达式（`access_rule_expression`）只支持 `trustScore` 与 `credentials`，无法读取 task 字段；按品类的资质校验必须在插件代码中完成，L7 表达式仅用于陪驾单的「教练资质 + 信任分」组合校验。

---

## 六、接口一览

| 方法与路径 | 用途 | 关键行为 |
|---|---|---|
| `POST /api/v1/auth/register` / `login` | 注册登录 | 手机号 + JWT，返回角色令牌 |
| `GET /api/v1/escort/services` | 服务目录 | 价目、数量规则、所需资质与中文标签 |
| `POST /api/v1/escort/orders` | 下单 | 目录校验、锁价、固化资质与类别 |
| `GET /api/v1/escort/orders/available` | 可抢订单 | 含服务字段、坐标与锁定金额 |
| `POST /api/v1/escort/orders/{id}/claim` | 抢单 | 越权、资质、信任分、资源状态校验 |
| `POST /api/v1/escort/orders/{id}/check-in` / `check-out` | 签到签退 | 同步 Task / Deal 状态，记录时间 |
| `POST /api/v1/escort/orders/{id}/confirm` | 确认支付 | 按锁定价结算，幂等 |
| `POST /api/v1/escort/orders/{id}/cancel` | 取消 | 按类别与接单状态计算罚分与退款 |
| `GET /api/v1/escort/cancel-rules` | 取消规则 | 顶层兼容字段 + `kinds` 分类策略 |
| `GET` / `POST /api/v1/resources` | 资源注册 | 能力标签与资质写入 L2 |
| `GET` / `PUT /api/v1/admin/rules` | 规则中心 | 在线调价/策略，版本留痕与回滚 |

---

## 七、前端：页面与数据层

| 模块 | 说明 |
|---|---|
| 路由结构 | `(protected)` 分组下按角色划分：用户下单与订单、司机大厅与收入、管理端规则与用户管理；共享布局负责鉴权与导航 |
| 数据获取 | TanStack Query 管理服务端状态，`use-service-catalog` / `use-cancel-rules` 拉取配置；WebSocket Hook 订阅订单事件 |
| 实时状态 | `order-realtime-store` 维护已抢订单集合，配合轮询补齐漏推；大厅支持列表与地图两种视图 |
| 价格与规则展示 | 金额一律取订单返回值或目录接口；取消倒计时与罚分文案按 `order_kind` 取策略，前端不硬编码 300/600 秒 |

---

## 八、测试：分层与已知基线

| 指标 | 数值 |
|---|---:|
| 后端全量测试通过 | 1094 |
| 服务单全链路用例 | 6 |
| 抢单准入用例 | 18 |
| 前端既有基线失败 | 26 |

- **覆盖重点**：锁价与改价回归、品类资质准入、并发抢单、超时与扩圈、签到签退状态同步、取消罚分、结算分账与幂等。
- **运行方式**：后端 `python -m pytest tests -q`；前端 `cd web && npm test`；构建 `npm run build`。
- **基线说明**：前端 26 项失败为既有问题，`payment-page` 25 项（未 mock `useCreatePayment`）与 `map-view.perf` 1 项。新增改动不得增加失败数。

---

## 九、发布：清单驱动部署与回滚

运行时改动必须登记到同步清单，部署按提交号拉取清单内文件；测试与文档目录不参与发布。

```bash
# 校验未提交改动是否都已登记
python scripts/check_sync_manifest.py --uncommitted

# 部署指定提交
cd /opt/umcp && ./sync.sh 8eaf585

# 回滚到上一运行时版本
cd /opt/umcp && ./sync.sh 45c831c
```

- **清单边界**：`deploy/sync-manifest.txt` 仅收录运行时代码与前端构建输入；`tests/`、`docs/` 不在清单内。
- **环境变量**：JWT 密钥、数据库连接、微信支付商户配置、高德地图 Key 通过 `.env` 注入；生产与开发使用不同支付实现。
- **容器与定时任务**：Docker Compose 提供开发、生产与灰度编排；systemd 定时任务负责备份与健康巡检，部署后可观察日志与健康端点。

---

## 十、扩展指南

### 新增服务品类（不改内核）

1. 在 `services.py` 的目录中增加 `ServiceOffering`（单位、价格、数量模式、资质）。
2. 在 `CREDENTIAL_LABELS` 补充资质中文名。
3. 前端下单页按目录渲染计费项与数量选择。
4. 为大堂与订单页补充展示字段（若目录结构未覆盖）。
5. 补一条下单到结算的测试用例。

### 新增行业插件

1. 新建 `plugins/<industry>/`，提供 `get_manifest()`。
2. 定义 Task / Resource 子类与领域标签。
3. 实现路由：发布、查询、抢单/派单、履约。
4. 注册规则默认值与准入表达式。
5. 按需实现 Worker（超时、扩圈、结算）。
6. 通过 `server.load_plugin()` 加载并补测试。

> 判断标准：如果只是「目录、价格、资质、页面」的差异，优先做成品类；如果任务生命周期、匹配方式或结算模型不同，才做成新插件。

---

## 十一、技术债与后续

- **订单信息仍是扁平结构**：`OrderInfo` 直接展开服务字段，后续可收敛为嵌套的服务值对象，减少字段扩散。
- **服务单不支持预约**：当前服务单仅实时；若开放预约，需要补充服务预约的匹配与取消梯度。
- **计价组件有限**：仅支持「目录单价 × 数量」，材料费、夜间加价、距离费需要新增价目组件。
- **前端基线测试**：26 项既有失败需单独修复，避免掩盖真实回归；建议在 CI 中固定基线数量。

---

*接口、规则键与命令以仓库当前实现为准 · 2026-11*
