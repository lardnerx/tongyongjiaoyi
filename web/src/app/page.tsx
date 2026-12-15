import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "即时百分百 · 网约车 +",
  description:
    "网约车 +：在位移之上叠加技能。下班叫车，自己开回家；爆胎、缺电、无法启动，即时响应。车辆、司机与技能三元交付，业务随时生长。",
};

const NAV_ITEMS = [
  { href: "#plus", label: "网约车+" },
  { href: "#instant", label: "即时响应" },
  { href: "#moat", label: "车辆+司机+技能" },
  { href: "#trust", label: "信任与安全" },
];

interface HomeService {
  name: string;
  tag: string;
  desc: string;
  icon: string;
  /** 暂时隐藏的品类：保留定义与入口，仅不在页面上展示。 */
  hidden?: boolean;
}

const SERVICES: HomeService[] = [
  {
    name: "陪驾",
    tag: "下班叫车 · 自己开回家",
    desc: "打车与练车合二为一：坐进驾驶位的是您，专业陪练始终在副驾。省心时有人接手，想练时方向盘在您手里。",
    icon: "wheel",
  },
  {
    name: "道路应急",
    tag: "爆胎 · 缺电 · 无法启动",
    desc: "不必在路边苦等。附近具备应急资质的师傅接单到场，换胎、搭电、处置一次完成。",
    icon: "bolt",
  },
  {
    name: "车辆养护",
    tag: "漆面 · 清洁 · 机油 · 滤芯 · 车机",
    desc: "漆面恢复、车面清洁、更换机油与滤芯、车机安装，技师带着工具上门处理，车不动，人到位。",
    icon: "car",
  },
  {
    name: "车业代理",
    tag: "年检 · 违章 · 保险",
    desc: "代理年检、代理违章处理、代理保险，流程与跑腿交给熟悉规则的人。",
    icon: "doc",
  },
  {
    name: "上门维修",
    hidden: true,
    tag: "水电 · 门锁",
    desc: "漏水、跳闸、门锁卡死，维修师傅带着工具直接上门处理。",
    icon: "wrench",
  },
  {
    name: "宠物照护",
    hidden: true,
    tag: "遛狗 · 喂养 · 洗护",
    desc: "临时加班或出差，毛孩子的喂食、遛弯与清洁有人接手。",
    icon: "paw",
  },
  {
    name: "家政保洁",
    hidden: true,
    tag: "日常 · 深度 · 家电",
    desc: "来客前、搬家后、换季大扫除，按小时约人上门。",
    icon: "sparkle",
  },
];

// 当前开放：陪驾、道路应急、车辆养护、车业代理；其余品类保留定义，仅不在页面上展示
const VISIBLE_SERVICES = SERVICES.filter((service) => !service.hidden);

/** 第一块：网约车 + 的三层含义。 */
const PLUS_LAYERS = [
  {
    title: "加「技能」",
    desc: "司机不只是驾驶者。陪练、换胎、搭电、代办，技能经认证后挂在人身上，派单即调人。",
  },
  {
    title: "加「场景」",
    desc: "通勤、下班、抛锚、年检，同一个大厅承接。场景变化，履约链路不变。",
  },
  {
    title: "加「弹性」",
    desc: "新增业务是一次技能上架，不是一次系统重写。业务边界随供给生长。",
  },
];

const FLOW = [
  { title: "写下需求", desc: "选服务、定位置、补一句备注，附近具备对应技能的人立刻收到。" },
  { title: "就近抢单", desc: "距离与技能双重匹配，对得上的人先看到订单，不浪费一次推送。" },
  { title: "未接单就扩圈", desc: "无人接应时自动扩大推送范围，需求不会停在等待里。" },
  { title: "完成再确认支付", desc: "签到、计时、签退全程留痕，服务结束后由您确认支付。" },
];

const SPEED_CARDS = [
  {
    title: "人到场，而不只是车到场",
    desc: "运力网络解决「谁来开」，技能网络解决「谁会处置」。同一张网，两种答案。",
  },
  {
    title: "两轮推送，无人接单自动扩圈",
    desc: "陪驾实时单 30 秒、上门服务单 60 秒触发扩圈；到点仍无人接应则自动结束，不占您的时间。",
  },
  {
    title: "一套履约节奏，承接所有技能",
    desc: "接单、签到、计时、签退、支付完全一致，换业务无需重新适应。",
  },
];

/** 第三块：三元结构。 */
const TRINITY = [
  {
    title: "车辆 · 资产",
    desc: "每一台车都是一个持续产生需求的资产：养护、应急、年检、练手，皆在其中。",
  },
  {
    title: "司机 · 运力",
    desc: "持证、可信、可调度的城市运力，既是驾驶者，也是服务的交付者。",
  },
  {
    title: "技能 · 接口",
    desc: "技能认证与人绑定，可增、可叠、可组合。新业务是一次上架，不是一次重构。",
  },
];

const TRUST_ITEMS = [
  { title: "技能认证准入", desc: "陪驾、应急、养护、代理分别校验资质，技能不符不会进入可抢范围。" },
  { title: "信任分门槛", desc: "服务完成后双方互评，评价沉淀为信任分，低分服务者无法通过抢单准入。" },
  { title: "金额下单即锁定", desc: "订单在下单时固定金额，后续调价只影响新订单，服务完成后按订单确认支付。" },
  { title: "全程留痕可追溯", desc: "订单号、签到签退时间、服务时长与支付结果均留档，沟通时报订单号即可。" },
];

/** 首页服务图标，避免引入图标库。 */
function ServiceIcon({ type }: { type: string }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (type === "wheel") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v6M4.2 17.4l5.2-3M19.8 17.4l-5.2-3" />
      </svg>
    );
  }
  if (type === "bolt") {
    return (
      <svg {...common}>
        <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
      </svg>
    );
  }
  if (type === "wrench") {
    return (
      <svg {...common}>
        <path d="M14.7 6.3a4 4 0 1 0 5 5L21 12l-9 9-3-3 9-9 1.7-2.7Z" />
        <path d="M6 18l2 2" />
      </svg>
    );
  }
  if (type === "paw") {
    return (
      <svg {...common}>
        <circle cx="7" cy="8" r="2" />
        <circle cx="12" cy="6" r="2" />
        <circle cx="17" cy="8" r="2" />
        <path d="M12 11c3 0 5 2 5 4.5S14.5 20 12 20s-5-2-5-4.5S9 11 12 11Z" />
      </svg>
    );
  }
  if (type === "car") {
    return (
      <svg {...common}>
        <path d="M19 16h1.2a1 1 0 0 0 1-1.2l-.6-3a2 2 0 0 0-1.3-1.6l-1.5-.5-2-3a2 2 0 0 0-1.7-1H8.9a2 2 0 0 0-1.7 1l-2 3-1.5.5a2 2 0 0 0-1.3 1.6l-.6 3A1 1 0 0 0 2.8 16H4" />
        <circle cx="7" cy="16.5" r="1.8" />
        <circle cx="17" cy="16.5" r="1.8" />
        <path d="M9 16.5h6" />
      </svg>
    );
  }
  if (type === "doc") {
    return (
      <svg {...common}>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
        <path d="M14 3v5h5" />
        <path d="M9 13h6M9 17h4" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M12 3l1.8 4.7L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.3L12 3Z" />
      <path d="M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15Z" />
    </svg>
  );
}

export default function HomePage() {
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-background">
      {/* 顶部导航 */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <Link href="/" className="flex items-center gap-2.5">
            <Image
              src="/brand/duck-logo.jpg"
              alt="即时百分百吉祥物"
              width={44}
              height={44}
              className="h-11 w-11 rounded-2xl object-cover shadow-sm"
              priority
            />
            <span className="leading-tight">
              <span className="block text-sm font-bold tracking-tight">即时百分百</span>
              <span className="block text-[11px] text-muted-foreground">网约车 +</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm text-muted-foreground lg:flex">
            {NAV_ITEMS.map((item) => (
              <a key={item.href} href={item.href} className="transition hover:text-primary">
                {item.label}
              </a>
            ))}
          </nav>

          <Button asChild size="sm" className="rounded-full px-4">
            <Link href="/login">立即体验</Link>
          </Button>
        </div>
      </header>

      <main>
        {/* 一句话说明项目是什么，放在页面最前端 */}
        <div className="border-b border-border/60 bg-primary/5">
          <div className="mx-auto w-full max-w-6xl px-5 py-3.5 text-center">
            <p className="text-base font-medium leading-7 text-foreground sm:text-lg">
              <span className="font-semibold text-primary">《即时》百分百</span>
              是网约车 +：在位移之上，叠加技能。
            </p>
            <p className="mt-1 text-base leading-7 text-muted-foreground sm:text-lg">
              一个入口，既叫得到车，也叫得到会处置车的人
            </p>
          </div>
        </div>

        {/* 第一块：网约车 + */}
        <section id="plus" className="relative scroll-mt-24 overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(900px_420px_at_15%_-10%,rgba(13,148,136,0.16),transparent_62%)]" />
          <div className="relative mx-auto grid w-full max-w-6xl items-center gap-10 px-5 pb-10 pt-12 lg:grid-cols-[1.05fr_0.95fr] lg:pb-14 lg:pt-20">
            <div>
              <p className="eyebrow">第一块 · 定位</p>
              <h1 className="mt-3 text-4xl font-black leading-[1.15] tracking-tight sm:text-5xl lg:text-6xl">
                网约车之上，
                <br />
                <span className="text-primary">还有「人」的价值。</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-8 text-muted-foreground">
                传统网约车交付位移；我们交付「位移 + 技能」。车抵达目的地，人也始终在场——
                下班叫车，自己开回家；路边抛锚，有人即刻到场。
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Button asChild size="lg">
                  <Link href="/login">立即体验</Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <a href="#instant">看三大块如何落地</a>
                </Button>
              </div>

              <div className="mt-8 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                {[
                  { k: "网约车 +", v: "位移之上叠加技能" },
                  { k: "30 / 60 秒", v: "无人接单自动扩圈" },
                  { k: "车辆 × 司机 × 技能", v: "三元组合交付" },
                  { k: "全程留痕", v: "每一单可追溯" },
                ].map((item) => (
                  <div key={item.v} className="rounded-2xl border border-border/70 bg-card/80 px-3 py-3 shadow-sm">
                    <p className="text-sm font-bold text-primary">{item.k}</p>
                    <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{item.v}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-md lg:max-w-none">
              <div className="absolute inset-6 rounded-[2.5rem] bg-primary/15 blur-3xl" />
              <Image
                src="/brand/duck-hero.jpg"
                alt="骑着电动车赶去接单的即时百分百吉祥物"
                width={720}
                height={720}
                className="relative w-full rounded-[2rem] object-cover shadow-lift"
                priority
              />
              <div className="absolute -left-1 top-6 rounded-2xl border border-border/70 bg-card/95 px-3 py-2 text-[11px] shadow-card sm:-left-4">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  需求已发布
                </span>
                <span className="mt-0.5 block text-muted-foreground">正在匹配附近具备该技能的人</span>
              </div>
              <div className="absolute -bottom-3 right-1 rounded-2xl border border-border/70 bg-card/95 px-3 py-2 text-[11px] shadow-card sm:right-2">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                  匹配成功，已接单
                </span>
                <span className="mt-0.5 block text-muted-foreground">接单后即可查看距离与联系方式</span>
              </div>
            </div>
          </div>

          {/* 「+」的三层含义 */}
          <div className="relative mx-auto w-full max-w-6xl px-5 pb-14 lg:pb-20">
            <div className="grid gap-4 md:grid-cols-3">
              {PLUS_LAYERS.map((item) => (
                <div key={item.title} className="surface surface-hover p-5">
                  <h3 className="text-base font-semibold text-primary">{item.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 第二块：即时响应 */}
        <section id="instant" className="scroll-mt-24 border-y border-border/60 bg-card/50">
          <div className="mx-auto w-full max-w-6xl px-5 py-14 lg:py-20">
            <div className="max-w-2xl">
              <p className="eyebrow">第二块 · 即时响应</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                下班叫车，自己开回家
              </h2>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                陪驾不是代驾的替代品，而是「打车 + 练车」的合二为一：省心时有人接手，想练时方向盘在您手里。
                同样的即时响应，也覆盖爆胎、缺电、无法启动——不让车主在路边苦等。
              </p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {SPEED_CARDS.map((card) => (
                <div key={card.title} className="surface surface-hover p-5">
                  <h3 className="text-base font-semibold">{card.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">{card.desc}</p>
                </div>
              ))}
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FLOW.map((step, index) => (
                <div key={step.title} className="relative rounded-2xl border border-border/70 bg-background p-5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                    {index + 1}
                  </span>
                  <h3 className="mt-3 text-sm font-semibold">{step.title}</h3>
                  <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 用户 */}
        <section id="user" className="scroll-mt-24">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 py-14 lg:grid-cols-2 lg:py-20">
            <div>
              <p className="eyebrow">给用户</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">让每一次需要，都有人到场</h2>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                不用在四五个 App 之间切换，也不用打电话比价。一个入口选服务、定位置、写备注，
                剩下的交给抢单大厅。订单页显示还要等多久，接单、到达、开始服务都会实时更新。
              </p>
              <ul className="mt-6 space-y-3 text-sm">
                {[
                  "一个入口四类服务：陪驾、道路应急、车辆养护、车业代理",
                  "自动定位当前位置，也可在地图上拖动选点",
                  "司机接单前可免费取消",
                  "服务完成后再确认支付，评价直接沉淀为信任分",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
                      ✓
                    </span>
                    <span className="text-muted-foreground">{item}</span>
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-7">
                <Link href="/login">立即体验</Link>
              </Button>
            </div>

            <div className="surface mx-auto w-full max-w-sm p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">订单进行中</span>
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary">
                  已接单
                </span>
              </div>
              <h3 className="mt-3 text-lg font-semibold">陪驾 · 下班自己开回家</h3>
              <p className="mt-1 text-xs text-muted-foreground">福田区车公庙 · 备注：地下车库 B2，白色 SUV</p>

              <div className="mt-5 space-y-4 border-l border-dashed border-border pl-4">
                {[
                  { title: "需求已发布", desc: "正在匹配附近具备陪驾技能的人", active: true },
                  { title: "陪练已接单", desc: "距离你 1.2 公里，正在赶来的路上", active: true },
                  { title: "副驾就位", desc: "您握方向盘，全程计时留痕", active: false },
                  { title: "确认支付", desc: "到家后由您确认并支付", active: false },
                ].map((node) => (
                  <div key={node.title} className="relative">
                    <span
                      className={
                        node.active
                          ? "absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-primary/15"
                          : "absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full bg-border"
                      }
                    />
                    <p className="text-sm font-medium">{node.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{node.desc}</p>
                  </div>
                ))}
              </div>

              <div className="mt-5 rounded-xl bg-accent/70 px-3 py-2.5 text-[11px] text-accent-foreground">
                未接单前可免费取消；接单后取消按平台规则处理。
              </div>
            </div>
          </div>
        </section>

        {/* 司机 */}
        <section id="driver" className="scroll-mt-24 border-y border-border/60 bg-card/50">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 py-14 lg:grid-cols-2 lg:py-20">
            <div className="order-2 surface mx-auto w-full max-w-sm p-5 lg:order-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">接单大厅</span>
                <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-600">
                  新单已播报
                </span>
              </div>
              {[
                { name: "陪驾 · 下班自己开回家", meta: "距我 0.8 公里 · 已认证陪驾技能" },
                { name: "道路应急 · 搭电启动", meta: "距我 1.6 公里 · 已认证应急技能" },
                { name: "车业代理 · 代理年检", meta: "距我 2.4 公里 · 明天到期" },
              ].map((order) => (
                <div key={order.name} className="mt-3 rounded-xl border border-border/70 bg-background px-3 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{order.name}</span>
                    <span className="text-[11px] text-primary">可抢</span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{order.meta}</p>
                </div>
              ))}
              <p className="mt-4 text-[11px] text-muted-foreground">
                技能就是接单的边界：您勾选哪些技能，大厅就推送哪些订单。
              </p>
            </div>

            <div className="order-1 lg:order-2">
              <p className="eyebrow">给司机</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                技能越多，路越不空
              </h2>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">
                会开车，就能接陪驾；再考一门技能，就能接应急、养护或代办。技能与您绑定，收入来源与您一起生长。
              </p>
              <ul className="mt-6 space-y-3 text-sm">
                {[
                  "技能自主勾选：陪驾、应急、养护、代理各自独立开通",
                  "新单弹窗、提示音与语音播报，忙时也不漏单",
                  "列表与地图双视图，先看距离再决定接不接",
                  "收入清单逐单可查，金额与分账结果回写订单",
                  "订单金额下单即固定，平台后续调整不影响已接订单",
                ].map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
                      ✓
                    </span>
                    <span className="text-muted-foreground">{item}</span>
                  </li>
                ))}
              </ul>
              <Button asChild className="mt-7">
                <Link href="/login">立即体验</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* 服务矩阵 */}
        <section className="mx-auto w-full max-w-6xl px-5 py-14 lg:py-20">
          <div className="max-w-2xl">
            <p className="eyebrow">第二块 · 服务矩阵</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">四类服务，一张技能网</h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              业务不同，履约方式不同；抢单、签到、计时、结算的体验一致。
            </p>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {VISIBLE_SERVICES.map((service) => (
              <div key={service.name} className="surface surface-hover flex flex-col p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <ServiceIcon type={service.icon} />
                  </span>
                  <div>
                    <h3 className="text-base font-semibold">{service.name}</h3>
                    <p className="text-[11px] text-muted-foreground">{service.tag}</p>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">{service.desc}</p>
              </div>
            ))}
            <div className="flex flex-col justify-between rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-5">
              <div>
                <h3 className="text-base font-semibold text-primary">技能上架，业务即生长</h3>
                <p className="mt-2 text-sm leading-7 text-muted-foreground">
                  新增业务是一次技能认证与目录上架，不需要重建一套下单与结算系统。
                </p>
              </div>
              <Link href="/login" className="mt-4 text-sm font-medium text-primary hover:underline">
                进入平台体验 →
              </Link>
            </div>
          </div>
        </section>

        {/* 信任 */}
        <section id="trust" className="scroll-mt-24 border-y border-border/60 bg-card/50">
          <div className="mx-auto w-full max-w-6xl px-5 py-14 lg:py-20">
            <div className="max-w-2xl">
              <p className="eyebrow">信任与安全</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">快，也要让人放心</h2>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {TRUST_ITEMS.map((item) => (
                <div key={item.title} className="surface p-5">
                  <h3 className="text-sm font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 第三块：车辆 + 司机 + 技能 */}
        <section id="moat" className="scroll-mt-24">
          <div className="mx-auto w-full max-w-6xl px-5 py-14 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
              <div>
                <p className="eyebrow">第三块 · 结构</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                  车辆 + 司机 + 技能，
                  <br />
                  一条不必焦虑自动驾驶的路径
                </h2>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">
                  自动驾驶回答的是「如何从 A 到 B」，回答不了「这台车今天需要人做什么」。
                  爆胎、缺电、无法启动、年检、练手——这些都必须有人到场。
                </p>
                <p className="mt-4 text-sm leading-7 text-muted-foreground">
                  所以我们把业务建在三个不会被算法替代的要素上：车辆是资产，司机是运力，技能是接口。
                  技能与人绑定，业务就能随时增加新的类型，而不必重新搭建一门生意。
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {TRINITY.map((item) => (
                  <div key={item.title} className="surface p-5">
                    <h3 className="text-sm font-semibold">{item.title}</h3>
                    <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.desc}</p>
                  </div>
                ))}
                <div className="rounded-2xl border border-dashed border-primary/30 bg-primary/5 p-5">
                  <h3 className="text-sm font-semibold text-primary">为什么不必焦虑</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">
                    算法能取代驾驶，取代不了「有人到场处置」。我们经营的是到场能力。
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { title: "对象化内核", desc: "任务、资源、交易、信任、治理跨业务共用，扩张边际成本递减。" },
                { title: "规则中心", desc: "准入、超时、扩圈、取消与结算策略在线调整并留痕，运营策略不依赖发版。" },
                { title: "技能即资产", desc: "按技能资质准入 + 三维评价 + 信任分门槛，形成可迁移的服务者信用档案。" },
                { title: "单城验证再复制", desc: "先把核心区域做密，再按「规则 + 技能 + 本地供给」复制到新城市。" },
              ].map((item) => (
                <div key={item.title} className="surface p-5">
                  <h3 className="text-sm font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 开发者 */}
        <section id="developer" className="scroll-mt-24 border-y border-border/60 bg-card/50">
          <div className="mx-auto w-full max-w-6xl px-5 py-14 lg:py-20">
            <div className="grid gap-10 lg:grid-cols-[1.05fr_0.95fr]">
              <div>
                <p className="eyebrow">给开发者</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
                  换一座城、换一门技能，
                  <br />
                  不必重写一套系统
                </h2>
                <p className="mt-3 text-sm leading-7 text-muted-foreground">
                  七层协议栈 + 插件清单：任务、资源、匹配、交易、信任、智能、治理皆为内核能力。
                  新业务是技能目录的一次上架，新行业是一个插件；B2C 下单到结算的闭环开箱即用。
                </p>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {[
                    "L1–L7 分层内核，行业差异下沉到插件",
                    "同一套下单 → 抢单 → 履约 → 支付 → 评价链路",
                    "服务目录、超时策略、计价均为单一事实源",
                    "规则表达式与技能准入可在线配置",
                  ].map((item) => (
                    <div key={item} className="rounded-2xl border border-border/70 bg-background px-4 py-3 text-xs leading-6 text-muted-foreground">
                      {item}
                    </div>
                  ))}
                </div>

                <div className="mt-5 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                  {["Python", "FastAPI", "Next.js App Router", "PostgreSQL", "WebSocket", "Docker"].map((tech) => (
                    <span key={tech} className="chip">{tech}</span>
                  ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-border/70 bg-[#0b2f2b] shadow-lift">
                <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
                  <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                  <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                  <span className="ml-2 text-[11px] text-white/50">plugin.json / 接入一门新技能</span>
                </div>
                <pre className="overflow-x-auto px-4 py-4 text-[11px] leading-6 text-teal-100">
{`{
  "name": "escort-driving",
  "domain": "escort",
  "task_types": ["escort_driving.tasks.EscortTask"],
  "resource_types": ["escort_driving.resources.CoachResource"],
  "skills": "escort_driving.services:OFFERINGS",
  "cancel_policy": "escort_driving.cancel_policy:RULES"
}`}
                </pre>
                <div className="border-t border-white/10 px-4 py-4 text-[11px] leading-6 text-white/70">
                  <p>server.load_plugin(&quot;escort_driving&quot;)</p>
                  <p className="text-white/40"># 路由、规则默认值、准入校验、Worker 一次性装配</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 底部 CTA */}
        <section className="mx-auto w-full max-w-6xl px-5 py-16">
          <div className="brand-gradient relative overflow-hidden rounded-[2rem] px-6 py-12 text-center text-white shadow-lift sm:px-10">
            <div className="pointer-events-none absolute -left-10 -top-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-20 right-0 h-56 w-56 rounded-full bg-amber-300/20 blur-3xl" />
            <Image
              src="/brand/duck-logo.jpg"
              alt="即时百分百吉祥物"
              width={72}
              height={72}
              className="relative mx-auto h-16 w-16 rounded-2xl object-cover ring-4 ring-white/25"
            />
            <h2 className="relative mt-5 text-2xl font-bold sm:text-3xl">现在需要，现在就有人到场</h2>
            <p className="relative mx-auto mt-3 max-w-xl text-sm leading-7 text-white/80">
              一个入口，四类服务，一张技能网。写下需求，附近具备对应技能的人即刻接单。
            </p>
            <div className="relative mt-7 flex justify-center">
              <Button asChild size="lg" className="bg-white text-primary hover:bg-white/90">
                <Link href="/login">立即体验</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60 bg-card/40">
        <div className="mx-auto w-full max-w-6xl px-5 py-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <Image
                src="/brand/duck-logo.jpg"
                alt="即时百分百"
                width={44}
                height={44}
                className="h-11 w-11 rounded-2xl object-cover"
              />
              <div>
                <p className="text-sm font-bold">即时百分百</p>
                <p className="mt-1 max-w-xs text-xs leading-6 text-muted-foreground">
                  网约车 + 技能：让每一次「现在就要」，都有人即时到场。
                </p>
              </div>
            </div>

            <div className="grid gap-6 text-xs sm:grid-cols-2">
              <div>
                <p className="text-sm font-semibold">了解我们</p>
                <div className="mt-2 flex flex-col gap-1.5 text-muted-foreground">
                  <Link href="/about" className="hover:text-primary">关于我们</Link>
                  <Link href="/terms" className="hover:text-primary">用户协议</Link>
                  <Link href="/privacy" className="hover:text-primary">隐私政策</Link>
                </div>
              </div>
              <div>
                <p className="text-sm font-semibold">联系我们</p>
                <div className="mt-2 flex flex-col gap-1.5 text-muted-foreground">
                  <a href="mailto:24338@qq.com" className="hover:text-primary">24338@qq.com</a>
                  <Link href="/login" className="hover:text-primary">登录 / 注册</Link>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col gap-1 border-t border-border/60 pt-5 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p>© {year} 深圳市华创科信息技术有限公司 版权所有</p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <a
                href="https://beian.miit.gov.cn"
                target="_blank"
                rel="noreferrer"
                className="hover:text-primary hover:underline"
              >
                粤ICP备2026155792号
              </a>
              <span>|</span>
              {/* 备案管局：广东省通信管理局 */}
              <a
                href="https://gdca.miit.gov.cn"
                target="_blank"
                rel="noreferrer"
                className="hover:text-primary hover:underline"
              >
                广东省通信管理局
              </a>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
