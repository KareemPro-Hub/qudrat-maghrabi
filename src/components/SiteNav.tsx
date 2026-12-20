import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Menu, X, LogOut } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { StudentPointsPill } from './StudentPointsWidget'
import { STUDENT_POINTS_LABEL, STUDENT_POINTS_PATH } from '../lib/studentPoints'

function dashboardPath(role?: string) {
  if (role === 'parent') return '/login'
  if (role && ['admin', 'teacher', 'content_manager', 'student_manager', 'quiz_manager'].includes(role)) return '/admin'
  return '/dashboard'
}

const links = [
  { to: '/', label: 'الرئيسية', icon: '/home/nav-icons/home.png' },
  { to: '/courses', label: 'الكورسات', icon: '/home/nav-icons/online-course.png' },
  { to: '/#qm-prices', label: 'الأسعار', icon: '/home/nav-icons/tags.png' },
  { to: '/#qm-reviews', label: 'آراء الطلاب', icon: '/home/nav-icons/thumbs-up-trust-v2.png' },
  { to: '/contact', label: 'تواصل معنا', icon: '/home/nav-icons/headset.png' },
]

export default function SiteNav() {
  const { user, profile, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  // الصفحة الرئيسية عندها شريطها الخاص المدمج داخل قسم الهيرو
  if (location.pathname === '/') return null

  async function handleSignOut() {
    setOpen(false)
    await signOut()
    navigate('/')
  }

  const isStudent = Boolean(user && profile?.role === 'student')
  const homePath = isStudent ? '/dashboard' : '/'
  const navLinks = links.map((l) => (l.to === '/' ? { ...l, to: homePath } : l))

  return (
    <div className="qm-topbar">
      <nav className="qm-nav qm-wrap">
        <Link className="qm-brand qm-brand-full" to={homePath}>
          <img src="/home/brand/logo.png" alt="قدرات المغربي" />
        </Link>

        <div className="qm-nav-links">
          {navLinks.map((l) => (
            <Link key={l.label} to={l.to}>
              <span className="qm-nav-icon" aria-hidden="true"><img src={l.icon} alt="" /></span>{l.label}
            </Link>
          ))}
        </div>

        <div className="qm-topbar-actions">
          {user ? (
            <>
              {isStudent && <StudentPointsPill compact />}
              <Link className="qm-topbar-icon-btn" to={dashboardPath(profile?.role)} aria-label="لوحة التحكم" title={profile?.full_name || 'لوحة التحكم'}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
                </svg>
              </Link>
              <button className="qm-topbar-icon-btn" onClick={handleSignOut} aria-label="تسجيل الخروج" title="تسجيل الخروج">
                <LogOut size={18} />
              </button>
            </>
          ) : (
            <Link className="qm-nav-cta" to="/login">ابدأ الآن</Link>
          )}
          <button className="qm-topbar-toggle qm-topbar-icon-btn" type="button" onClick={() => setOpen((o) => !o)} aria-label="القائمة" aria-expanded={open}>
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="qm-topbar-mobile open qm-wrap">
          {navLinks.map((l) => (
            <Link key={l.label} to={l.to} onClick={() => setOpen(false)}>{l.label}</Link>
          ))}
          {user ? (
            <>
              {isStudent && <Link to={STUDENT_POINTS_PATH} onClick={() => setOpen(false)}>{STUDENT_POINTS_LABEL}</Link>}
              <Link to={dashboardPath(profile?.role)} onClick={() => setOpen(false)}>لوحة التحكم</Link>
              <button type="button" onClick={handleSignOut}>تسجيل الخروج</button>
            </>
          ) : (
            <>
              <Link to="/login" onClick={() => setOpen(false)}>تسجيل الدخول</Link>
              <Link to="/login" onClick={() => setOpen(false)}>ابدأ الآن</Link>
            </>
          )}
        </div>
      )}
    </div>
  )
}
