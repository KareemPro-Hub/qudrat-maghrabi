export const GOLDEN_SECTIONS_COURSE_ID = '6aab68b7-eab2-401f-b98e-8f7e9689835e'
export const GOLDEN_SECTIONS_ADMIN_PATH = '/admin/quizzes/golden-sections'
export const GOLDEN_SECTION_EXPLANATION_ROUTE = '/golden-sections/:sectionId/explanation'
export const GOLDEN_LIVE_PATH = '/golden-sections/live'
export const GOLDEN_LIVE_ADMIN_PATH = '/admin/courses/golden-live'
export const GOLDEN_LIVE_REGISTRATIONS_ADMIN_PATH = `${GOLDEN_LIVE_ADMIN_PATH}?view=registrations`

export type GoldenSectionCatalogEntry = {
  id: string
  title: string
  is_free: boolean
  can_access: boolean
  section_video_id: string | null
}

export type GoldenLiveSession = {
  id: string
  title: string
  starts_at: string
  ends_at: string | null
  zoom_url: string
  is_published: boolean
}

const riyadhDate = new Intl.DateTimeFormat('ar-SA', {
  calendar: 'gregory', dateStyle: 'full', timeStyle: 'short', timeZone: 'Asia/Riyadh',
})

export function formatGoldenSessionTime(value: string) {
  return riyadhDate.format(new Date(value))
}

export function isZoomJoinUrl(value: string) {
  return /^https:\/\/(?:[a-z\d-]+\.)*zoom\.us\/(?:j|w|my|meeting\/register|webinar\/register)\/\S+$/i.test(value)
}
