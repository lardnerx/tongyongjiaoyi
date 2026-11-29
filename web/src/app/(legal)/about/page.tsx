import Link from "next/link";
import Image from "next/image";

export const metadata = {
  title: "关于我们",
};

const COMPANY_NAME =
  process.env.NEXT_PUBLIC_COMPANY_NAME ?? "深圳市华创科信息技术有限公司";
const CREDIT_CODE =
  process.env.NEXT_PUBLIC_CREDIT_CODE ?? "91440300797966290H";
const ICP_NUMBER = process.env.NEXT_PUBLIC_ICP_NUMBER ?? "粤ICP备2026155792号";
const CONTACT_EMAIL =
  process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "24338@qq.com";

interface ServiceItem {
  name: string;
  tag: string;
  description: string;
}

const SERVICES: ServiceItem[] = [
  { name: "陪驾", tag: "实时 / 预约", description: "临时出行直接呼叫，预约可先定时间与教练" },
  { name: "道路应急", tag: "补胎 · 搭电 · 充电", description: "路边抛锚不用挪车，有资质的师傅接单赶到" },
  { name: "上门维修", tag: "水电 · 门锁", description: "漏水、跳闸、门锁卡死，师傅带工具上门" },
  { name: "宠物照护", tag: "遛狗 · 喂养 · 洗护", description: "加班或出差时，毛孩子的日常有人接手" },
  { name: "家政保洁", tag: "日常 · 深度 · 家电", description: "来客前、搬家后、换季大扫除，按需约人上门" },
];

const COVERAGE = [
  {
    scene: "生活",
    desc: "家里漏水跳闸、门锁卡住，来客前需要收拾，宠物临时需要遛弯与喂食。",
  },
  {
    scene: "工作",
    desc: "临时加班、出差与会议改期，出行与照护安排被打乱时，用一个入口补上缺口。",
  },
  {
    scene: "商务",
    desc: "客户接待、商务出行的用车与道路应急保障，需要可靠且在身边的人。",
  },
];

export default function AboutPage() {
  return (
    <div className="space-y-6 text-sm leading-7 text-gray-600">
      <header className="flex items-center gap-3 border-b border-gray-100 pb-5">
        <Image
          src="/brand/duck-logo.jpg"
          alt="《即时》百分百黄鸭吉祥物"
          width={44}
          height={44}
          className="h-11 w-11 shrink-0 rounded-xl object-cover shadow-sm"
        />
        <div className="space-y-0.5">
          <h1 className="text-xl font-semibold text-gray-900">关于我们</h1>
          <p className="text-xs text-gray-400">《即时》百分百 · 城市即时服务</p>
        </div>
      </header>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-gray-900">平台简介</h2>
        <p>
          《即时》百分百是由{COMPANY_NAME}运营的城市即时服务平台。平台主张“让即时需求获得即时满足”，
          把生活、工作与商务中那些等不起的需求，交给附近有资质、能马上到场的人。
        </p>
        <p>
          目前平台覆盖陪驾、道路应急、上门维修、宠物照护与家政保洁五类服务：需求方写下需求并锁定位置，
          附近具备对应资质的服务者就近接单；签到、计时、签退与支付全程留痕。所有品类共用同一套接单大厅与履约流程，
          新增品类以目录与规则配置的方式接入，不改变用户已经熟悉的下单方式。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-gray-900">生活、工作与商务全面覆盖</h2>
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100 bg-gray-50/60 text-xs">
          {COVERAGE.map((item) => (
            <li key={item.scene} className="flex gap-3 px-4 py-3">
              <span className="w-14 shrink-0 font-medium text-gray-700">{item.scene}</span>
              <span className="min-w-0 flex-1 text-gray-500">{item.desc}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-gray-900">服务范围</h2>
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100 bg-gray-50/60 text-xs">
          {SERVICES.map((service) => (
            <li key={service.name} className="flex items-start gap-3 px-4 py-3">
              <span className="w-20 shrink-0 text-gray-700">{service.name}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-gray-500">{service.description}</span>
                <span className="mt-0.5 block text-[11px] text-gray-400">{service.tag}</span>
              </span>
              <span className="shrink-0 rounded-full bg-green-50 px-2 py-0.5 text-[11px] text-green-600">
                已上线
              </span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-gray-400">
          各品类按所需资质校验接单范围，缺少对应资质的服务者不会收到该类订单。
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-gray-900">我们提供的服务</h2>
        <p>· 需求发布与订单管理：实时单、预约单两种模式，支持取消规则与信用约束。</p>
        <p>· 就近匹配与承接：按位置与资质过滤，附近服务者实时收到推送，未接单自动扩大范围。</p>
        <p>· 在线支付与对账：支持微信支付，订单款项可查询、可追溯。</p>
        <p>· 履约与安全：签到签退、服务时长记录、异常订单监控。</p>
        <p>· 评价与信用：服务完成后双向互评，形成可积累的信用档案。</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-gray-900">品牌形象</h2>
        <div className="overflow-hidden rounded-lg border border-gray-100">
          <Image
            src="/brand/duck-hero.jpg"
            alt="戴着头盔、骑着电动车赶去接单的黄鸭吉祥物"
            width={720}
            height={720}
            className="h-auto w-full object-cover"
          />
        </div>
        <p>
          平台吉祥物是一只戴着头盔、挎着工具包、骑电动车出发的黄鸭。它代表我们想做的事：
          需求一出现就上路，而不是让用户在等待里反复确认。黄色是即刻响应的提示色，青绿色是城市的通行色，
          两者拼成平台的视觉基调。
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-gray-900">主体信息</h2>
        <dl className="divide-y divide-gray-100 rounded-lg border border-gray-100 bg-gray-50/60 text-xs">
          <div className="flex gap-3 px-4 py-3">
            <dt className="w-28 shrink-0 text-gray-400">运营主体</dt>
            <dd className="text-gray-700">{COMPANY_NAME}</dd>
          </div>
          <div className="flex gap-3 px-4 py-3">
            <dt className="w-28 shrink-0 text-gray-400">统一社会信用代码</dt>
            <dd className="font-mono tracking-wide text-gray-700">{CREDIT_CODE}</dd>
          </div>
          <div className="flex gap-3 px-4 py-3">
            <dt className="w-28 shrink-0 text-gray-400">ICP 备案号</dt>
            <dd className="text-gray-700">
              <a
                href="https://beian.miit.gov.cn"
                target="_blank"
                rel="noreferrer"
                className="hover:text-gray-900 hover:underline"
              >
                {ICP_NUMBER}
              </a>
            </dd>
          </div>
          <div className="flex gap-3 px-4 py-3">
            <dt className="w-28 shrink-0 text-gray-400">客服邮箱</dt>
            <dd className="text-gray-700">
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="hover:text-gray-900 hover:underline"
              >
                {CONTACT_EMAIL}
              </a>
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold text-gray-900">联系我们</h2>
        <p>
          如您在使用过程中遇到订单、支付、账号或隐私相关问题，欢迎通过客服邮箱
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="mx-1 text-blue-500 hover:underline"
          >
            {CONTACT_EMAIL}
          </a>
          与我们联系，我们会在收到后尽快处理并回复。
        </p>
      </section>

      <div className="flex items-center gap-4 border-t border-gray-100 pt-5">
        <Link href="/login" className="text-blue-500 hover:underline">
          ← 返回登录
        </Link>
        <Link href="/terms" className="text-gray-500 hover:underline">
          用户协议
        </Link>
        <Link href="/privacy" className="text-gray-500 hover:underline">
          隐私政策
        </Link>
      </div>
    </div>
  );
}
