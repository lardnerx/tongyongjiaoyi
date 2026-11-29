# 陪驾服务整改总结报告

- 日期：2026-11-29
- 范围：陪驾插件（`plugins/escort_driving`）服务单能力、计价、准入、超时/取消策略
- 代码仓库：`umcp-core`
- 结论：架构评审建议的 5 项整改全部完成；后端全量测试 1094 项通过，前端构建通过；运行时版本 `8eaf585` 可发布。

---

## 一、整改背景与目标

服务清单经历了两轮业务调整：取消网约车，应急服务（补胎/搭电/充电）合并为一项，新增及时维修、即时宠物、即时家政下单页。功能铺开后暴露出一组结构性问题：

1. 服务价目在前端与后端各存一份，运营改价后展示与结算不一致；
2. 下单后金额未锁定，改价会影响存量订单；
3. 抢单准入一律要求 `coach_license`，服务单缺少按品类校验资质的能力；
4. 订单没有类别概念，陪驾与上门服务共用同一套超时/取消规则；
5. 服务单缺少覆盖履约与结算的全链路测试。

整改按「先消除金额不一致，再对象化，再准入与策略，最后补全链路测试」的顺序推进，共 5 项。

---

## 二、总体结果

| 序号 | 整改项 | 状态 | 提交 |
|---|---|---|---|
| 1 | 价格锁定与单一事实源 | 已完成 | `767137a` |
| 2 | 服务目录对象化（`ServiceOffering` + `/escort/services`） | 已完成 | `767137a` |
| 3 | 资源能力与准入按品类区分 | 已完成 | `45c831c` |
| 4 | 订单 kind 与超时/取消策略 | 已完成 | `8eaf585` |
| 5 | 服务单全链路测试 | 已完成 | `5d1e68f` |

第 1、2 项存在强依赖：目录不是单一事实源，锁定金额就没有可信来源，因此合并为一次提交，顺序上仍是先 1 后 2。

---

## 三、逐项改造内容

### 3.1 价格锁定与单一事实源

**问题**：前端硬编码价目，后端规则可改价；下单只记录服务类型与数量，结算时按当前规则回算，导致「页面价格、订单价格、结算价格」三者可能不一致。

**改造**：

- 服务价目收敛到插件内 `services.py` 的 `SERVICE_OFFERINGS`，运营覆盖统一走规则键 `escort.pricing.service_unit_prices`；
- 下单时把金额写入 `task.structured_fields["service_amount"]`，订单对象自带成交价；
- `EscortPaymentSchema.calculate()` 优先读取锁定价，`metadata.locked_amount` 留痕；
- 订单查询 `OrderInfo.service_amount` 优先返回锁定价，历史订单缺失时按目录回算；
- 前端下单页与订单页改为读取 `/escort/services` 与订单返回值，不再维护价目常量。

**效果**：改价只影响新订单；存量订单的展示金额与结算金额同源。

### 3.2 服务目录对象化

`ServiceOffering` 统一描述一个服务品类：编码、分组、名称、单位、默认价、计费模式（次/分钟/小时）、数量步进与上下限、可选服务内容。配套函数：

- `get_offering()` / `service_unit_price()` / `service_amount()`：目录查询与计价；
- `validate_service_item()`：校验服务内容是否属于该品类；
- `normalize_service_quantity()`：按计费模式归一化数量（充电 10 分钟整数倍、家政 1–8 小时）；
- `service_catalog()`：组装 `GET /api/v1/escort/services` 的响应。

下单校验、L4 计价、前端渲染三处共用同一份定义，新增品类只需改一处目录。

### 3.3 资源能力与准入按品类区分

**问题**：`plugin.json` 的准入表达式固定为 `hasCredential('coach_license') && trustScore >= 4.0`，且表达式引擎不支持读取 task 字段，无法表达「按品类要求不同资质」。

**改造**：

- `ServiceOffering.required_credentials` 声明品类资质：
  - 补胎 / 搭电 / 充电：`roadside_assistance`
  - 及时维修：`maintenance`
  - 即时宠物：`pet_care`
  - 即时家政：`housekeeping`
- 下单把资质要求固化到 `task.structured_fields["required_credentials"]`，历史订单按 `service_type` 回退；
- 抢单准入在插件代码中按订单所需资质校验，缺失时返回 403 并给出中文提示（如「缺少所需资质（道路救援资质）」）；
- 陪驾单（含 `coach_license`）继续走完整 L7 表达式（资质 + 信任分）；服务单的品类资质已单独校验，L7 只补信任分门槛 4.0；
- 迁移宽限保留：平台尚未采集任何准入数据时放行并告警，避免历史司机被一次性拦死；
- 目录响应同时下发 `required_credentials` 与 `required_credentials_label`，供前端展示。

### 3.4 订单 kind 与超时/取消策略

**问题**：订单只区分 `order_type`（实时/预约），没有「陪驾 / 上门服务」类别；超时与取消规则对所有实时单一律 300 秒、接单后取消不罚分，不符合两类业务的成本结构。

**改造**：

- `EscortTask` 新增 `order_kind`：有 `service_type` 为 `service`，否则为 `escort`，固化到 `structured_fields` 并随 `OrderInfo` 下发；历史订单按 `service_type` 回退；
- 新增 `cancel_policy.py` 作为超时/取消策略的唯一事实源，按类别读取规则键：

| 策略 | 陪驾（escort） | 上门/应急服务（service） |
|---|---|---|
| 未接单超时 | 300 秒 | 600 秒 |
| 扩圈广播 | 30 秒后 | 60 秒后 |
| 实时单接单后取消 | 0 分（可运营开启） | 1.0 分 |
| 预约单取消 | 沿用 24h/12h/4h/0h 梯度罚分 | 不适用（只走实时抢单） |

- `RealtimeCancelWorker` 按订单类别取阈值，扩展广播补充 `order_kind` 与 `service_amount`；
- 取消接口按类别计算罚分：预约单走梯度（仅陪驾），实时单在司机接单后按类别罚分；
- `/cancel-rules` 新增 `kinds`（两类别的超时、扩圈、接单后罚分），保留顶层字段兼容旧前端；
- 前端 `useCancelRules.kindRules()` 按订单类别取策略，订单详情倒计时与取消弹窗文案随类别与接单状态变化。

### 3.5 服务单全链路测试

新增 `tests/test_escort_service_order_e2e.py`，覆盖：

- 补胎单完整链路：下单 → 大厅可见 → 抢单 → 签到 → 签退 → 确认支付；校验类别、锁定金额、时间戳、Deal 状态迁移、佣金 20%/司机分成 80%、重复确认幂等；
- 计费模式参数化：充电 30 分钟 90 元、家政 2 小时 100 元、维修 80 元/次；
- 品类资质准入：只有教练资质抢补胎单返回 403，订单保持 `published` 且不建交易；
- 接单后取消：订单与 Deal 均取消，扣 1 分信用分；
- 价格锁定回归：下单后改价 50 → 80，最终结算仍为 50。

---

## 四、关键设计决策与取舍

1. **资质校验放在插件代码而非 L7 表达式**：L7 表达式只能读 `trustScore` 与 `credentials`，无法按 task 字段变化；硬编码表达式会退化为「一单一规则」。取舍是准入逻辑分散到插件，但保留了 L7 对陪驾单的完整校验能力。
2. **服务单不套用预约梯度罚分**：服务单当前只支持实时下单，预约梯度语义不成立；若后续开放预约服务，需要新增独立的服务预约罚分规则。
3. **陪驾沿用历史规则键**：`escort.cancel.realtime.*` 不改名，避免存量运营配置失效；服务单新增 `escort.cancel.service.*`。规则缺失时由代码默认值兜底，不依赖规则表预置。
4. **锁定价随订单固化**：没有把价格放进 Deal 作为唯一来源，因为报价发生在抢单时，而下单页/订单页在抢单前就需要展示金额；`structured_fields["service_amount"]` 是下单即锁定的最早可信点。
5. **迁移宽限优先于强校验**：完全无准入数据的历史司机仍可接单并告警，避免上线即造成供给断崖；一旦平台采集了资质（资源或用户凭证），缺失即拒绝。

---

## 五、验证结果

| 项目 | 结果 |
|---|---|
| 后端全量测试 | 1094 passed |
| 新增服务单全链路测试 | 6 passed |
| 抢单准入测试（含品类资质） | 17 passed |
| 取消策略与 Worker 测试 | 通过（含服务单 600 秒/60 秒扩圈） |
| 前端构建 `npm run build` | 通过 |
| 前端单测 | 本次相关 6 项通过；全量仍有 26 项基线失败 |
| 同步清单校验 | 通过（101 条） |

前端 26 项失败与本次整改无关，属既有基线：`payment-page.test` 25 项（未 mock `useCreatePayment`）、`map-view.perf.test` 1 项。建议单独立项修复，避免长期掩盖真实回归。

---

## 六、上线与回滚

**部署（运行时改动，含第 1–4 步）**

```bash
cd /opt/umcp && ./sync.sh 8eaf585
```

**回滚**

- 回滚第 4 步、保留价格锁定与品类准入：

```bash
cd /opt/umcp && ./sync.sh 45c831c
```

- 回滚本次全部整改（回到整改前）：

```bash
cd /opt/umcp && ./sync.sh ddc2cba
```

**说明**：`5d1e68f` 仅新增测试文件，不参与发布，无需部署。

---

## 七、风险与遗留事项

1. **司机资质覆盖不足（上线阻塞项，需运营先铺数据）**
   现网司机大多只有 `coach_license`。上线后抢应急/维修/宠物/家政单会被 403。需通过资源注册 `POST /api/v1/resources` 的 `capabilities`（`type=certification`、对应 `name`、`verified=true`）或用户 `metadata.credentials` 授予对应品类资质。

2. **服务单不支持预约**
   服务下单页仅提供实时单；若业务需要预约服务，需要补充服务预约的匹配与罚分策略。

3. **接单后取消罚分的有效性边界**
   罚分只降低 `overall_score`、不改变维度分；对尚无评价记录的用户，扣分后综合分仍从 0 起算，约束力有限。若需要更强约束，建议引入取消次数累计或资金侧违约金。

4. **服务计价能力仍较基础**
   目前仅支持「目录单价 × 数量」，没有材料费、夜间加价、上门距离费等。后续如需扩展，应在 `ServiceOffering` 之上增加价目组件，而不是散落在计价函数中。

5. **订单类别尚未在界面显性展示**
   `order_kind` 已随接口下发，当前主要用于策略分支。若需要在大厅/订单列表区分「陪驾 / 上门服务」，可直接使用该字段，无需再推断 `service_type`。

6. **前端基线失败需清理**
   26 项既有失败会削弱「测试通过」的信号价值，建议优先修复 `payment-page.test` 的 mock 缺失。

---

## 八、附录

### 8.1 提交清单

| 提交 | 说明 |
|---|---|
| `ddc2cba` | 服务清单调整（整改前基线） |
| `767137a` | 服务目录单一事实源，下单锁定服务金额 |
| `45c831c` | 抢单准入按服务品类校验资质 |
| `8eaf585` | 订单类别与超时/取消策略按陪驾/上门服务区分 |
| `5d1e68f` | 服务单全链路测试（下单到确认支付） |

### 8.2 新增/变更的接口与规则键

**接口**

- `GET /api/v1/escort/services`：服务目录（价目、数量规则、所需资质）；
- `GET /api/v1/escort/cancel-rules`：新增 `kinds.escort` / `kinds.service`；
- `GET /api/v1/escort/orders/{id}`：`OrderInfo` 新增 `order_kind`，`service_amount` 优先返回锁定价。

**规则键**

| 键 | 默认值 | 用途 |
|---|---|---|
| `escort.pricing.service_unit_prices` | 目录默认价 | 服务单价覆盖 |
| `escort.cancel.realtime.timeout_seconds` | 300 | 陪驾未接单超时 |
| `escort.cancel.realtime.expand_after_seconds` | 30 | 陪驾扩圈 |
| `escort.cancel.realtime.after_assign_penalty` | 0.0 | 陪驾接单后取消罚分 |
| `escort.cancel.service.timeout_seconds` | 600 | 服务单未接单超时 |
| `escort.cancel.service.expand_after_seconds` | 60 | 服务单扩圈 |
| `escort.cancel.service.after_assign_penalty` | 1.0 | 服务单接单后取消罚分 |
| `escort.cancel.scheduled.penalty_tiers` | 24h/12h/4h/0h 梯度 | 陪驾预约单取消罚分 |

### 8.3 主要变更文件

- `plugins/escort_driving/services.py`：服务目录、资质声明、中文标签；
- `plugins/escort_driving/pricing.py`：锁定价优先；
- `plugins/escort_driving/tasks.py`：`order_kind` 固化；
- `plugins/escort_driving/cancel_policy.py`：类别与超时/取消策略单一事实源；
- `plugins/escort_driving/api/orders.py`：下单锁定、品类准入、取消罚分、规则接口；
- `plugins/escort_driving/workers/realtime_cancel.py`：按类别超时与扩圈；
- `plugins/escort_driving/plugin.json` / `__init__.py`：新增规则默认值；
- `web/src/hooks/use-cancel-rules.ts`、`web/src/types/escort.ts`、订单详情页、取消弹窗：按类别展示；
- `tests/test_escort_claim.py`、`tests/test_escort_cancel_policy.py`、`tests/test_escort_cancel_rules_endpoint.py`、`tests/test_realtime_cancel_worker.py`、`tests/test_escort_service_order_e2e.py`：新增与扩充测试。

---

**总体评价**：本次整改把「价格、目录、资质、订单类别、策略」五类原本散落在前后端与硬编码中的事实，收敛到少数几个明确的单一事实源上；服务单从「能下单」推进到「有准入、有策略、有结算、有回归测试」的可运营状态。剩余风险主要在运营数据铺设与既有前端测试基线，而非本次架构改动本身。
