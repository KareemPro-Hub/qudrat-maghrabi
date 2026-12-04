import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, SectionToolbar, Spinner, TableWrap } from '../../components/admin/lightKit'
import { GOLDEN_LIVE_ADMIN_PATH, formatGoldenSessionTime } from '../../lib/goldenSections'
import { supabase } from '../../lib/supabase'

const PAGE_SIZE = 25

type Registration = {
  student_id: string
  full_name: string | null
  phone: string | null
  registered_at: string
}

type RegistrationPage = {
  total: number
  matched: number
  rows: Registration[]
}

export default function AdminGoldenLiveRegistrations() {
  const [draft, setDraft] = useState('')
  const [request, setRequest] = useState({ search: '', page: 0 })
  const [result, setResult] = useState<RegistrationPage | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      const { data, error } = await supabase.rpc('get_golden_live_registration_page', {
        p_search: request.search, p_offset: request.page * PAGE_SIZE,
      }).abortSignal(controller.signal)

      if (controller.signal.aborted) return
      if (error || !data) {
        setError(true)
        return
      }
      const registrations = data as RegistrationPage
      const lastIndex = Math.max(0, Math.ceil(registrations.matched / PAGE_SIZE) - 1)
      if (request.page > lastIndex) {
        setRequest({ ...request, page: lastIndex })
        return
      }
      setResult(registrations)
    }
    void load()
    return () => controller.abort()
  }, [request])

  function update(search: string, page = 0) {
    setError(false)
    setResult(null)
    setRequest({ search, page })
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    update(draft.trim())
  }

  const pageCount = Math.ceil((result?.matched ?? 0) / PAGE_SIZE)

  return (
    <>
      <SectionToolbar title="الطلاب المسجّلون" subtitle="دورة الأقسام الذهبية المجانية على زوم"
        action={<Link to={GOLDEN_LIVE_ADMIN_PATH} className="row-action">العودة إلى الحصص</Link>} />
      <section className="admin-card golden-registry-toolbar" aria-label="بحث في المسجّلين">
        <div>
          <strong>إجمالي المسجّلين</strong>
          <span className="golden-registry-total" aria-live="polite">{result?.total.toLocaleString('en') ?? (error ? '—' : '…')}</span>
        </div>
        <form className="admin-form golden-registry-search" role="search" onSubmit={search}>
          <input type="search" aria-label="ابحث بالاسم أو الجوال" placeholder="ابحث بالاسم أو الجوال" value={draft}
            maxLength={120} onChange={event => setDraft(event.target.value)} />
          <button className="primary-admin" type="submit">بحث</button>
          {(draft || request.search) && <button className="row-action" type="button" onClick={() => { setDraft(''); update('') }}>مسح</button>}
        </form>
      </section>

      {error ? (
        <EmptyState text="تعذّر تحميل قائمة المسجّلين." action={
          <button className="row-action" type="button" onClick={() => update(request.search, request.page)}>إعادة المحاولة</button>
        } />
      ) : !result ? <div role="status" aria-label="جاري تحميل قائمة المسجّلين"><Spinner /></div> : result.rows.length === 0 ? (
        <EmptyState text={request.search ? 'لا توجد نتائج مطابقة للبحث.' : 'لم يسجّل أي طالب في الدورة بعد.'} />
      ) : (
        <>
          <TableWrap>
            <table aria-label="طلاب دورة الأقسام الذهبية">
              <thead><tr><th scope="col">اسم الطالب</th><th scope="col">رقم الجوال</th><th scope="col">وقت التسجيل (السعودية)</th></tr></thead>
              <tbody>
                {result.rows.map(row => (
                  <tr key={row.student_id}>
                    <td>{row.full_name || 'طالب'}</td>
                    <td>{row.phone ? <bdi dir="ltr">{row.phone}</bdi> : '—'}</td>
                    <td><time dateTime={row.registered_at}>{formatGoldenSessionTime(row.registered_at)}</time></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          {pageCount > 1 && (
            <nav className="golden-registry-pagination" aria-label="صفحات المسجّلين">
              <button className="row-action" type="button" disabled={request.page === 0}
                onClick={() => update(request.search, request.page - 1)}>السابق</button>
              <span>صفحة {request.page + 1} من {pageCount}</span>
              <button className="row-action" type="button" disabled={request.page + 1 >= pageCount}
                onClick={() => update(request.search, request.page + 1)}>التالي</button>
            </nav>
          )}
        </>
      )}
    </>
  )
}
