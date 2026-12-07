import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, CreditCard, GraduationCap, PlayCircle, RefreshCw, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'

const periods = [7, 30, 90] as const
type Period = typeof periods[number]
const dailyMetrics = { registrations: 'الحسابات الجديدة', attempts: 'محاولات الاختبار', payments: 'مدفوعات Paymob' }
type DailyMetric = keyof typeof dailyMetrics
type DailyPoint = Record<DailyMetric, number> & { date: string }
type PlatformReport = {
  period: { start: string; end: string }
  registrations: number
  viewers: number
  attempts: number
  activeSubscribers: number
  confirmedPayments: number
  money: { currency: string; amount_minor: number; total: number }[]
  courses: { id: string; title: string; subject: string; viewers: number; attempts: number; passed: number }[]
  daily: DailyPoint[]
}
const stages = { visits: 'زيارات الموقع', registrations: 'إنشاء الحساب', firstLessons: 'بدء أول درس', purchases: 'الشراء المتتبَّع' }
type StageCounts = Record<keyof typeof stages, number>
type MarketingReport =
  | { status: 'not_configured' }
  | { status: 'connected'; totals: StageCounts; campaigns: (StageCounts & { source: string; name: string })[]; campaignCount: number }

const number = new Intl.NumberFormat('en-US')
const shortDate = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const gaReport = 'https://analytics.google.com/analytics/web/?authuser=5#/a418896833p567786746/realtime/overview'

function moneyLabel(amount: number, currency: string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'code' }).format(amount / 100)
}

export default function AdminPerformance() {
  const [days, setDays] = useState<Period>(30)
  const [reload, setReload] = useState(0)
  const [dailyMetric, setDailyMetric] = useState<DailyMetric>('registrations')
  const [sourceFilter, setSourceFilter] = useState('')
  const [platform, setPlatform] = useState<PlatformReport | null>()
  const [marketing, setMarketing] = useState<MarketingReport | null>()

  function selectPeriod(next: Period) {
    if (next === days) return
    setPlatform(undefined)
    setMarketing(undefined)
    setDays(next)
  }

  function refresh() {
    setPlatform(undefined)
    setMarketing(undefined)
    setReload((value) => value + 1)
  }

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller

    async function loadPlatform() {
      try {
        const { data, error } = await supabase.rpc('admin_platform_performance', { p_days: days }).abortSignal(signal)
        if (!signal.aborted) setPlatform(error || !data ? null : data as PlatformReport)
      } catch {
        if (!signal.aborted) setPlatform(null)
      }
    }

    async function loadMarketing() {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session) throw new Error('Session required')
        const response = await fetch(`/api/platform-performance?days=${days}`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
          signal,
          cache: 'no-store',
        })
        if (!response.ok) throw new Error('Marketing report unavailable')
        const report: MarketingReport = await response.json()
        if (!signal.aborted) setMarketing(report)
      } catch {
        if (!signal.aborted) setMarketing(null)
      }
    }

    void loadPlatform()
    void loadMarketing()
    return () => controller.abort()
  }, [days, reload])

  const kpis = [
    { label: 'حسابات طلاب جديدة', value: platform?.registrations, icon: Users, color: 'purple' },
    { label: 'طلاب شاهدوا درسًا', value: platform?.viewers, icon: PlayCircle, color: 'pink' },
    { label: 'محاولات الاختبار', value: platform?.attempts, icon: GraduationCap, color: 'green' },
    { label: 'مدفوعات Paymob مؤكدة', value: platform?.confirmedPayments, icon: CreditCard, color: 'gold' },
  ]
  const maxDaily = Math.max(1, ...(platform?.daily.map((day) => day[dailyMetric]) ?? []))
  const campaigns = marketing?.status === 'connected'
    ? marketing.campaigns.filter(({ source, name }) => `${source} ${name}`.toLowerCase().includes(sourceFilter.trim().toLowerCase()))
    : []

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <section className="admin-card min-w-0 flex flex-wrap items-center justify-between gap-4 p-5" aria-label="الفترة والتحديث">
        <div>
          <h2 className="text-lg font-black text-brand-navy">المنصة كاملة</h2>
          <p className="mt-1 text-sm text-gray-600">
            {platform ? <>{shortDate.format(new Date(platform.period.start))} – {shortDate.format(new Date(platform.period.end))} · </> : null}
            بتوقيت السعودية
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="الفترة" className="flex flex-wrap gap-1 rounded-xl bg-purple-50 p-1">
            {periods.map((period) => (
              <button key={period} type="button" aria-pressed={period === days} onClick={() => selectPeriod(period)}
                className={`rounded-lg px-3 py-2 text-sm font-bold ${period === days ? 'bg-brand-purple text-white' : 'text-brand-purple hover:bg-purple-100'}`}>
                آخر {period} يوم
              </button>
            ))}
          </div>
          <button type="button" className="btn-outline inline-flex items-center gap-2" onClick={refresh}>
            <RefreshCw size={16} aria-hidden="true" /> تحديث
          </button>
        </div>
      </section>

      <section aria-label="مؤشرات المنصة" aria-busy={platform === undefined} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, icon: Icon, color }) => (
          <article key={label} className={`kpi-card ${color}`}>
            <div className="kpi-card-row">
              <div><div className="kpi-label">{label}</div><div className="kpi-value">{value === undefined ? (platform === null ? '—' : '…') : number.format(value)}</div></div>
              <span className="kpi-icon"><Icon size={20} aria-hidden="true" /></span>
            </div>
          </article>
        ))}
      </section>
      {platform === null && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">تعذّر تحميل بيانات المنصة. اضغط «تحديث» للمحاولة مرة أخرى.</p>}

      {platform && (
        <section className="admin-card min-w-0 p-5" aria-labelledby="performance-daily">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h2 id="performance-daily" className="text-lg font-black text-brand-navy">النشاط اليومي</h2>
            <label className="flex items-center gap-2 text-sm font-bold">
              المؤشر
              <select value={dailyMetric} onChange={(event) => setDailyMetric(event.target.value as DailyMetric)} className="rounded-lg border border-purple-200 bg-white p-2">
                {Object.entries(dailyMetrics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          </div>
          <div className="flex h-32 items-end gap-0.5 rounded-xl border-b border-purple-200 bg-purple-50/60 px-2 pt-2" aria-hidden="true">
            {platform.daily.map((day) => (
              <span key={day.date} className="min-w-0 flex-1 rounded-t bg-brand-purple"
                style={{ height: `${day[dailyMetric] / maxDaily * 100}%` }}
                title={`${shortDate.format(new Date(day.date))} · ${number.format(day[dailyMetric])}`} />
            ))}
          </div>
          <div className="mt-2 flex justify-between text-xs text-gray-600" aria-hidden="true">
            <span>{shortDate.format(new Date(platform.period.start))}</span><span>{shortDate.format(new Date(platform.period.end))}</span>
          </div>
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-bold text-brand-purple">عرض الأرقام اليومية</summary>
            <table className="admin-table mt-3 w-full text-sm">
              <thead><tr><th scope="col">اليوم</th><th scope="col">{dailyMetrics[dailyMetric]}</th></tr></thead>
              <tbody>{platform.daily.map((day) => <tr key={day.date}><td>{shortDate.format(new Date(day.date))}</td><td>{number.format(day[dailyMetric])}</td></tr>)}</tbody>
            </table>
          </details>
        </section>
      )}

      <section className="admin-card min-w-0 p-5" aria-labelledby="performance-marketing" aria-busy={marketing === undefined}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="performance-marketing" className="flex items-center gap-2 text-lg font-black text-brand-navy">
            <BarChart3 size={20} aria-hidden="true" /> التسويق ورحلة الطالب
          </h2>
          <a href={gaReport} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-brand-purple underline">فتح Google Analytics</a>
        </div>
        {marketing === undefined && <p role="status" className="mt-4 text-sm text-gray-600">جاري تحميل بيانات التسويق…</p>}
        {marketing === null && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">تعذّر تحميل بيانات التسويق. جرّب التحديث أو افتح Google Analytics.</p>}
        {marketing?.status === 'not_configured' && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">عرض أرقام Google Analytics هنا ينتظر تفعيل صلاحية القراءة للمنصة.</p>}
        {marketing?.status === 'connected' && (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
              {(Object.keys(stages) as (keyof StageCounts)[]).map((stage) => (
                <div key={stage} className="rounded-xl bg-purple-50 p-3">
                  <dt className="text-sm font-bold text-gray-700">{stages[stage]}</dt>
                  <dd className="mt-1 text-xl font-black text-brand-purple">{number.format(marketing.totals[stage])}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-gray-600">الأرقام تُظهر الأحداث المسجّلة لكل مرحلة على الموقع بعد موافقة الزوّار على القياس.</p>
            <div className="my-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-black text-brand-navy">أهم مصادر الزيارات والحملات</h3>
              <input type="search" value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}
                aria-label="ابحث في المصادر والحملات" placeholder="ابحث في المصادر والحملات" className="rounded-lg border border-purple-200 px-3 py-2 text-sm" />
            </div>
            {campaigns.length ? (
              <div className="table-wrap max-w-full overflow-x-auto">
                <table className="admin-table w-full text-sm">
                  <thead><tr>{['المصدر', 'الحملة', ...Object.values(stages)].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                  <tbody>{campaigns.map((row) => (
                    <tr key={JSON.stringify([row.source, row.name])}>
                      <td><bdi>{row.source}</bdi></td><td><bdi>{row.name}</bdi></td>
                      {(Object.keys(stages) as (keyof StageCounts)[]).map((stage) => <td key={stage}>{number.format(row[stage])}</td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="text-sm text-gray-600">مفيش مصادر مطابقة في الفترة المختارة.</p>}
            {marketing.campaignCount > marketing.campaigns.length && <p className="mt-3 text-xs text-gray-600">يعرض التقرير أول {marketing.campaigns.length} مصدر وحملة حسب عدد الزيارات.</p>}
          </>
        )}
      </section>

      {platform && (
        <div className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-2">
          <section className="admin-card min-w-0 p-5" aria-labelledby="performance-payments">
            <h2 id="performance-payments" className="text-lg font-black text-brand-navy">الاشتراكات والمدفوعات</h2>
            <p className="my-4 text-sm">طلاب عندهم وصول ساري حاليًا <strong className="ms-2 text-brand-purple">{number.format(platform.activeSubscribers)}</strong></p>
            {platform.money.length ? (
              <ul className="mb-4 divide-y divide-purple-100">
                {platform.money.map((entry) => (
                  <li key={entry.currency} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                    <span>{number.format(entry.total)} عملية مؤكدة عبر Paymob</span>
                    <strong dir="ltr">{moneyLabel(entry.amount_minor, entry.currency)}</strong>
                  </li>
                ))}
              </ul>
            ) : <p className="mb-4 text-sm text-gray-600">مفيش مدفوعات Paymob مؤكدة في الفترة المختارة.</p>}
            <Link to="/admin/enrollments" className="text-sm font-bold text-brand-purple underline">فتح إدارة الاشتراكات</Link>
          </section>
          <section className="admin-card min-w-0 p-5" aria-labelledby="performance-learning">
            <h2 id="performance-learning" className="text-lg font-black text-brand-navy">أداء الكورسات</h2>
            <p className="my-3 text-xs text-gray-600">المشاهدة محسوبة حسب آخر وقت مسجّل لكل طالب ودرس.</p>
            {platform.courses.length ? (
              <div className="table-wrap max-w-full overflow-x-auto">
                <table className="admin-table w-full text-sm">
                  <thead><tr>{['الكورس', 'طلاب شاهدوا', 'محاولات الاختبار', 'محاولات ناجحة'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                  <tbody>{platform.courses.map((course) => (
                    <tr key={course.id}>
                      <td>{course.title}<span className="block text-xs text-gray-600">{course.subject === 'verbal' ? 'اللفظي' : 'الكمي'}</span></td>
                      <td>{number.format(course.viewers)}</td><td>{number.format(course.attempts)}</td><td>{number.format(course.passed)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="text-sm text-gray-600">مفيش نشاط تعلّم مسجّل في الفترة المختارة.</p>}
          </section>
        </div>
      )}
    </div>
  )
}
