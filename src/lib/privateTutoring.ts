import { supabase } from './supabase'

export const PRIVATE_TUTORING_PATH = '/private-tutoring'
export const PRIVATE_TUTORING_ADMIN_PATH = '/admin/private-tutoring'
export const PRIVATE_TUTORING_PLAN_CODE = 'private_tutoring'
export const PRIVATE_TUTORING_PRICE_SAR = 2500

export type PrivateTutoringSlot = {
  slot_date: string
  day_of_week: number
  start_time_label: string
  end_time_label: string
  is_booked: boolean
  is_mine: boolean
  my_booking_id: string | null
  my_status: 'booked' | 'completed' | 'cancelled' | null
  my_zoom_url: string | null
}

export type PrivateTutoringBooking = {
  id: string
  slot_date: string
  day_of_week: number
  start_time_label?: string
  end_time_label?: string
  status: 'booked' | 'completed' | 'cancelled'
  zoom_url: string
  teacher_notes: string
  student_name: string
  student_email: string
  student_phone: string
  created_at: string
  updated_at?: string
  is_enrolled?: boolean
}

export type PrivateTutoringStatus = {
  authenticated: boolean
  has_booked: boolean
  can_enroll: boolean
  is_enrolled: boolean
  booking: PrivateTutoringBooking | null
  enrollment: {
    id: string
    amount_sar: number
    status: string
    enrolled_at: string
  } | null
}

const ARABIC_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
]

export function getArabicWeekday(dayOfWeek: number): string {
  return ARABIC_WEEKDAYS[dayOfWeek] || ''
}

export function formatSlotDateParts(slotDate: string): {
  weekday: string
  dayNumber: string
  monthName: string
  fullArabic: string
} {
  const [y, m, d] = slotDate.split('-').map((n) => Number(n))
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return { weekday: '', dayNumber: slotDate, monthName: '', fullArabic: slotDate }
  }
  const dt = new Date(Date.UTC(y, m - 1, d))
  const weekday = ARABIC_WEEKDAYS[dt.getUTCDay()] || ''
  const monthName = ARABIC_MONTHS[m - 1] || ''
  return {
    weekday,
    dayNumber: String(d),
    monthName,
    fullArabic: `${weekday} ${d} ${monthName} ${y}`,
  }
}

export function isValidMeetingUrl(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:'
      && (parsed.hostname === 'zoom.us'
        || parsed.hostname.endsWith('.zoom.us')
        || parsed.hostname === 'meet.google.com')
  } catch {
    return false
  }
}

export function groupSlotsByWeek(slots: PrivateTutoringSlot[]): Array<{
  weekKey: string
  label: string
  slots: PrivateTutoringSlot[]
}> {
  const groups: Array<{ weekKey: string; label: string; slots: PrivateTutoringSlot[] }> = []
  const map = new Map<string, PrivateTutoringSlot[]>()

  for (const slot of slots) {
    const [y, m, d] = slot.slot_date.split('-').map((n) => Number(n))
    const dt = new Date(Date.UTC(y, m - 1, d))
    const sunday = new Date(dt)
    sunday.setUTCDate(dt.getUTCDate() - dt.getUTCDay())
    const key = sunday.toISOString().slice(0, 10)
    const existing = map.get(key)
    if (existing) {
      existing.push(slot)
    } else {
      const list = [slot]
      map.set(key, list)
      const startParts = formatSlotDateParts(key)
      groups.push({
        weekKey: key,
        label: `أسبوع ${startParts.dayNumber} ${startParts.monthName}`,
        slots: list,
      })
    }
  }
  return groups
}

export async function notifyPrivateTutoringEmail(
  type: 'private_tutoring_booking' | 'private_tutoring_update',
  bookingId: string,
): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) return false

    const res = await fetch('/api/send-email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        type,
        data: { bookingId },
      }),
    })
    return res.ok
  } catch {
    return false
  }
}
