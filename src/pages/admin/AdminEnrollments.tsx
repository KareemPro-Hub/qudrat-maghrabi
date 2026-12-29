import { useEffect, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { SectionToolbar, StatusBadge, TagBadge, Spinner, EmptyState, Modal, avatarClass, initials } from '../../components/admin/lightKit'
import { useAdminScope, subjectLabel } from '../../components/admin/AdminScopeContext'
import CurrencySymbol from '../../components/CurrencySymbol'
import { formatMoney } from '../../utils/formatMoney'
import { VERBAL_COURSE_TITLE, type PlanScope } from '../../lib/subscriptionPlans'

type RevenueSplitRecord = {
  attempt_id: string
  plan_code: string
  plan_scope: PlanScope
  gross_display_minor: number
  verbal_share_bps: number
  verbal_share_minor: number
  platform_share_minor: number
  paid_at: string
}

const statusVariant: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { paid: 'success', pending: 'warning', failed: 'danger', refunded: 'neutral' }
const statusLabels: Record<string, string> = { paid: 'مدفوع', pending: 'بانتظار الدفع', failed: 'فشل', refunded: 'مسترجع' }
const packageClass = ['', 'featured', 'pro']

export default function AdminEnrollments() {
  const { scope, isPlatformOwner, isVerbalStaff } = useAdminScope()
  const isVerbal = isVerbalStaff
  const isVerbalView = isVerbalStaff || scope === 'verbal'
  const canGrantVerbal = isVerbalStaff || (isPlatformOwner && scope === 'verbal')
  const isAllView = !isVerbalStaff && scope === 'all'
  const [enrollments, setEnrollments] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [showIncomplete, setShowIncomplete] = useState(false)
  const [loading, setLoading] = useState(true)

  const [storePrices, setStorePrices] = useState<Record<string, number>>({})
  const [revenueSplits, setRevenueSplits] = useState<RevenueSplitRecord[]>([])
  const [verbalCourses, setVerbalCourses] = useState<{ id: string; title: string }[]>([])
  const [grantForm, setGrantForm] = useState<{ email: string; course: string; expiry: string } | null>(null)
  const [granting, setGranting] = useState(false)

  useEffect(() => { void loadEnrollments() }, [scope])
  useEffect(() => {
    if (!canGrantVerbal) return
    void supabase.from('courses').select('id, title').eq('subject', 'verbal').order('title')
      .then(({ data }) => setVerbalCourses(data || []))
  }, [canGrantVerbal])

  async function loadEnrollments() {
      setLoading(true)
      const enrollQuery = supabase
        .from('enrollments')
        .select('*, profiles(full_name, email), courses!inner(title, price, subject)')
        .order('enrolled_at', { ascending: false })
      if (!isAllView) {
        enrollQuery.eq('courses.subject', isVerbalView ? 'verbal' : 'quantitative')
      }

      const splitsQuery = supabase
        .from('payment_revenue_splits')
        .select('attempt_id, plan_code, plan_scope, gross_display_minor, verbal_share_bps, verbal_share_minor, platform_share_minor, paid_at')
        .order('paid_at', { ascending: false })
      if (isVerbalView) {
        splitsQuery.in('plan_scope', ['verbal', 'combo'])
      } else if (!isAllView) {
        splitsQuery.in('plan_scope', ['quantitative', 'combo'])
      }

      const [{ data: rows }, { data: subs }, { data: plans }, { data: splits }] = await Promise.all([
        enrollQuery,
        supabase.from('store_subscriptions').select('latest_transaction_id, original_transaction_id, product_id'),
        supabase.from('store_subscription_plans').select('product_id, web_price_minor'),
        splitsQuery,
      ])
      const planPrice: Record<string, number> = {}
      for (const plan of plans || []) planPrice[plan.product_id] = (plan.web_price_minor || 0) / 100
      const byTransaction: Record<string, number> = {}
      for (const sub of subs || []) {
        const price = planPrice[sub.product_id]
        if (price === undefined) continue
        if (sub.latest_transaction_id) byTransaction[sub.latest_transaction_id] = price
        if (sub.original_transaction_id) byTransaction[sub.original_transaction_id] = price
      }
      setStorePrices(byTransaction)
      setRevenueSplits((splits || []) as RevenueSplitRecord[])
      setEnrollments(rows || [])
      setLoading(false)
  }

  async function grantAccess(event: React.FormEvent) {
    event.preventDefault()
    if (!grantForm?.course || granting) return
    setGranting(true)
    const { error } = await supabase.rpc('grant_verbal_access', {
      p_student_email: grantForm.email,
      p_course: grantForm.course,
      p_expires_at: grantForm.expiry ? `${grantForm.expiry}T23:59:59+03:00` : null,
    })
    setGranting(false)
    if (error) {
      toast.error(error.message === 'student_not_found' ? 'لا يوجد حساب طالب نشط بهذا البريد.'
        : error.message === 'invalid_expiry' ? 'اختر تاريخ انتهاء قادمًا.' : 'تعذّر منح الوصول.')
      return
    }
    setGrantForm(null)
    toast.success('تم منح الطالب الوصول للدورة')
    await loadEnrollments()
  }

  // شراء المتجر لا يرسل المبلغ في الإيصال، فنعرض سعر الباقة بدل صفر.
  const amountOf = (e: any) => e.amount_paid ?? storePrices[e.payment_reference] ?? e.courses?.price ?? 0

  // محاولات الدفع غير المكتملة تُخفى افتراضيًا ولا تُحذف: الـwebhook يحتاج صفها
  // لو أكمل الطالب الدفع لاحقًا، وهي كذلك قائمة عملاء محتملين.
  const incompleteCount = enrollments.filter((e) => e.payment_status === 'pending').length

  const q = search.toLowerCase()
  const filtered = enrollments
    .filter((e) => (showIncomplete ? e.payment_status === 'pending' : e.payment_status !== 'pending'))
    .filter((e) => e.profiles?.full_name?.toLowerCase().includes(q) || e.courses?.title?.toLowerCase().includes(q))

  const paid = enrollments.filter((e) => e.payment_status === 'paid')
  const totalRevenue = paid.reduce((s, e) => s + amountOf(e), 0)

  const now = new Date()
  const thisMonth = paid.filter((e) => new Date(e.enrolled_at).getMonth() === now.getMonth() && new Date(e.enrolled_at).getFullYear() === now.getFullYear())
  const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const lastMonth = paid.filter((e) => { const d = new Date(e.enrolled_at); return d.getMonth() === lastMonthDate.getMonth() && d.getFullYear() === lastMonthDate.getFullYear() })
  const thisMonthRevenue = thisMonth.reduce((s, e) => s + amountOf(e), 0)
  const lastMonthRevenue = lastMonth.reduce((s, e) => s + amountOf(e), 0)
  const growth = lastMonthRevenue > 0 ? Math.round(((thisMonthRevenue - lastMonthRevenue) / lastMonthRevenue) * 100) : (thisMonthRevenue > 0 ? 100 : 0)

  // Per-course package breakdown (top 3 by paid enrollment count)
  const byCourse: Record<string, { title: string; price: number; count: number }> = {}
  paid.forEach((e) => {
    const cid = e.course_id
    if (!cid) return
    if (!byCourse[cid]) byCourse[cid] = { title: e.courses?.title || 'كورس', price: e.courses?.price || 0, count: 0 }
    byCourse[cid].count++
  })
  const packages = Object.values(byCourse).sort((a, b) => b.count - a.count).slice(0, 3)
  const totalPaidCount = paid.length || 1

  // Simple 7-bar sparkline from last 7 enrollment-days revenue
  const sparkDays = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(now); d.setDate(d.getDate() - (6 - i))
    const dayRevenue = paid.filter((e) => { const ed = new Date(e.enrolled_at); return ed.toDateString() === d.toDateString() }).reduce((s, e) => s + amountOf(e), 0)
    return dayRevenue
  })
  const maxSpark = Math.max(...sparkDays, 1)

  const splitSummary = revenueSplits.reduce(
    (acc, row) => {
      const gross = Number(row.gross_display_minor) || 0
      const verbal = Number(row.verbal_share_minor) || 0
      const platform = Number(row.platform_share_minor) || 0
      acc.totalOrders += 1
      acc.grossMinor += gross
      acc.verbalMinor += verbal
      acc.platformMinor += platform
      if (row.plan_scope === 'verbal') {
        acc.verbalStandaloneOrders += 1
        acc.verbalStandaloneMinor += verbal
        acc.verbalStandaloneGrossMinor += gross
      } else if (row.plan_scope === 'combo') {
        acc.comboOrders += 1
        acc.comboVerbalMinor += verbal
        acc.comboPlatformMinor += platform
        acc.comboGrossMinor += gross
      } else {
        acc.quantOrders += 1
        acc.quantPlatformMinor += platform
      }
      return acc
    },
    {
      totalOrders: 0,
      grossMinor: 0,
      verbalMinor: 0,
      platformMinor: 0,
      quantOrders: 0,
      quantPlatformMinor: 0,
      verbalStandaloneOrders: 0,
      verbalStandaloneMinor: 0,
      verbalStandaloneGrossMinor: 0,
      comboOrders: 0,
      comboVerbalMinor: 0,
      comboPlatformMinor: 0,
      comboGrossMinor: 0,
    },
  )

  return (
    <>
      <SectionToolbar title="الاشتراكات والإيرادات" subtitle="راقب نمو الاشتراكات وحركة المدفوعات والباقات."
        action={canGrantVerbal && <button className="primary-admin" disabled={!verbalCourses.length}
          onClick={() => setGrantForm({ email: '', course: verbalCourses[0].id, expiry: '' })}>
          <Plus size={16} /> إضافة اشتراك داخلي
        </button>}
      />
      {grantForm && (
        <Modal title="إضافة اشتراك لفظي" onClose={() => !granting && setGrantForm(null)}>
          <form className="grid gap-4" onSubmit={grantAccess}>
            <label className="grid gap-1">بريد الطالب المسجّل
              <input type="email" required value={grantForm.email} onChange={(event) => setGrantForm({ ...grantForm, email: event.target.value })} />
            </label>
            <label className="grid gap-1">الدورة
              <select value={grantForm.course} onChange={(event) => setGrantForm({ ...grantForm, course: event.target.value })}>
                {verbalCourses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
              </select>
            </label>
            <label className="grid gap-1">تاريخ الانتهاء بتوقيت السعودية (اختياري)
              <input type="date" value={grantForm.expiry} onChange={(event) => setGrantForm({ ...grantForm, expiry: event.target.value })} />
            </label>
            <button type="submit" className="primary-admin" disabled={granting}>{granting ? 'جارٍ الحفظ…' : 'منح الوصول'}</button>
          </form>
        </Modal>
      )}

      <div className="revenue-hero">
        <div>
          <small>{isVerbalView ? (isPlatformOwner ? 'إجمالي مستحقات قسم اللفظي (كل الوقت)' : 'إجمالي مستحقاتك (كل الوقت)') : isAllView ? 'إجمالي إيرادات المنصة بالكامل (كل الوقت)' : 'إجمالي إيرادات قسم الكمي (كل الوقت)'}</small>
          <strong>{formatMoney(totalRevenue)} <b><CurrencySymbol /></b></strong>
          <p><span>{growth >= 0 ? '↑' : '↓'} {Math.abs(growth)}%</span> مقارنة بالشهر الماضي</p>
        </div>
        <div className="revenue-spark">
          {sparkDays.map((v, i) => <i key={i} style={{ height: `${Math.max(8, (v / maxSpark) * 100)}%` }} />)}
        </div>
      </div>

      {!loading && (
        <article className="admin-card data-card" style={{ marginBottom: 18 }}>
          <header className="card-head">
            <div>
              <h3>{isVerbalView ? (isPlatformOwner ? `مستحقات قسم «${VERBAL_COURSE_TITLE}» والباكدج` : `مستحقاتك من «${VERBAL_COURSE_TITLE}» والباكدج`) : 'توزيع الإيرادات (الكمي واللفظي)'}</h3>
              <p>
                {isVerbalView
                  ? 'الحساب التلقائي لصافي نسبة اللفظي: 50% من اللفظي فقط، و25% من باكدج الكمي واللفظي.'
                  : 'الحساب التلقائي للصافي: الكمي 100% للمنصة · اللفظي 50% / 50% · الباكدج 75% للمنصة و25% للفظي.'}
              </p>
            </div>
          </header>
          <div className="package-grid" style={{ marginBottom: 0 }}>
            {isVerbalView ? (
              <>
                <article className="package-card featured">
                  <header><span>{VERBAL_COURSE_TITLE} (50%)</span><b>{splitSummary.verbalStandaloneOrders} عملية</b></header>
                  <strong>{formatMoney(splitSummary.verbalStandaloneMinor / 100)} <CurrencySymbol /></strong>
                  <p>صافي حصة اللفظي من مبيعات اللفظي فقط</p>
                </article>
                <article className="package-card pro">
                  <header><span>باكدج الكمي واللفظي (25%)</span><b>{splitSummary.comboOrders} عملية</b></header>
                  <strong>{formatMoney(splitSummary.comboVerbalMinor / 100)} <CurrencySymbol /></strong>
                  <p>صافي حصة اللفظي من مبيعات الباكدج المشترك</p>
                </article>
                <article className="package-card">
                  <header><span>إجمالي صافي مستحقات اللفظي</span><b>{splitSummary.totalOrders} عملية</b></header>
                  <strong>{formatMoney(splitSummary.verbalMinor / 100)} <CurrencySymbol /></strong>
                  <p>مجموع نسبة اللفظي من المبيعات المؤكدة عبر الموقع</p>
                </article>
              </>
            ) : (
              <>
                <article className="package-card">
                  <header><span>صافي حصة المنصة والكمي</span><b>{splitSummary.totalOrders} عملية</b></header>
                  <strong>{formatMoney(splitSummary.platformMinor / 100)} <CurrencySymbol /></strong>
                  <p>الكمي ({splitSummary.quantOrders}) + 75% باكدج ({splitSummary.comboOrders}) + 50% لفظي ({splitSummary.verbalStandaloneOrders})</p>
                </article>
                <article className="package-card featured">
                  <header><span>مستحقات مدرس اللفظي</span><b>{splitSummary.verbalStandaloneOrders + splitSummary.comboOrders} عملية</b></header>
                  <strong>{formatMoney(splitSummary.verbalMinor / 100)} <CurrencySymbol /></strong>
                  <p>50% من «{VERBAL_COURSE_TITLE}» + 25% من الباكدج المشترك</p>
                </article>
                <article className="package-card pro">
                  <header><span>إجمالي مبيعات الموقع (6 أشهر)</span><b>إجمالي</b></header>
                  <strong>{formatMoney(splitSummary.grossMinor / 100)} <CurrencySymbol /></strong>
                  <p>صافي المحصّل بعد أي أكواد خصم مطبّقة</p>
                </article>
              </>
            )}
          </div>
        </article>
      )}

      {loading ? <Spinner /> : (
        <div className="package-grid">
          {packages.length === 0 ? <EmptyState text="لا توجد اشتراكات مدفوعة بعد" /> : packages.map((p, i) => (
            <article className={`package-card ${packageClass[i]}`} key={p.title}>
              <header><span>{p.title}</span><b>{p.price} <CurrencySymbol /></b></header>
              <strong>{p.count}</strong>
              <p>اشتراك مدفوع</p>
              <i><u style={{ width: `${Math.round((p.count / totalPaidCount) * 100)}%` }} /></i>
              <footer><span>{Math.round((p.count / totalPaidCount) * 100)}% من الاشتراكات</span></footer>
            </article>
          ))}
        </div>
      )}

      {loading ? null : (
        <article className="admin-card data-card" data-searchable>
          <header className="card-head">
            <div>
              <h3>{showIncomplete ? 'محاولات لم تكتمل' : 'أحدث الاشتراكات'}</h3>
              <p>{showIncomplete ? 'طلاب فتحوا صفحة الدفع ولم يكملوها — عملاء محتملون' : 'حركة الاشتراكات والمدفوعات الأخيرة'}</p>
            </div>
            {(incompleteCount > 0 || showIncomplete) && (
              <button type="button" onClick={() => setShowIncomplete((v) => !v)} className="ghost-button">
                {showIncomplete ? 'رجوع للاشتراكات' : `محاولات لم تكتمل (${incompleteCount})`}
              </button>
            )}
          </header>
          <div className="filter-bar" style={{ marginBottom: 14 }}>
            <label><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث باسم الطالب أو الكورس..." /></label>
          </div>
          {filtered.length === 0 ? <EmptyState text={showIncomplete ? 'لا توجد محاولات غير مكتملة' : 'لا يوجد اشتراكات بعد'} /> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>الطالب</th><th>الكورس</th><th>تاريخ الاشتراك</th><th>القيمة</th><th>طريقة الدفع</th><th>الحالة</th></tr></thead>
                <tbody>
                  {filtered.map((e, i) => (
                    <tr key={e.id}>
                      <td><span className={`person-avatar ${avatarClass(i)}`}>{initials(e.profiles?.full_name)}</span><b>{e.profiles?.full_name || '—'}</b></td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span>{e.courses?.title || '—'}</span>
                          {isAllView && <TagBadge variant={e.courses?.subject === 'verbal' ? 'orange' : 'purple'}>{subjectLabel(e.courses?.subject)}</TagBadge>}
                        </div>
                      </td>
                      <td>{new Date(e.enrolled_at).toLocaleDateString('ar-SA')}</td>
                      <td><strong>{formatMoney(amountOf(e))} <CurrencySymbol /></strong></td>
                      <td>{e.payment_method || '—'}</td>
                      <td><StatusBadge variant={statusVariant[e.payment_status] || 'neutral'}>{statusLabels[e.payment_status] || e.payment_status}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      )}
    </>
  )
}
