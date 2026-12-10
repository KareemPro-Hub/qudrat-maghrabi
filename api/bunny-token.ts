import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'

type ApiRequest = {
  method?: string
  body?: Record<string, unknown>
  headers: { authorization?: string }
}

type ApiResponse = {
  status(code: number): ApiResponse
  json(body: unknown): ApiResponse
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { videoId, courseId } = req.body ?? {}
  if (
    typeof videoId !== 'string'
    || typeof courseId !== 'string'
    || !/^[A-Za-z0-9_-]{6,80}$/.test(videoId.trim())
    || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(courseId.trim())
  ) {
    return res.status(400).json({ error: 'videoId and courseId required' })
  }
  const safeVideoId = videoId.trim()
  const safeCourseId = courseId.trim()

  // التحقق من الجلسة
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' })
  const token = authHeader.replace('Bearer ', '')

  const supabase = createClient(
    process.env.VITE_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  // التحقق من المستخدم
  const { data: { user }, error: userError } = await supabase.auth.getUser(token)
  if (userError || !user) return res.status(401).json({ error: 'Invalid token' })

  const { data: access, error: accessError } = await supabase.rpc('get_video_playback_access', {
    p_student_id: user.id,
    p_course_id: safeCourseId,
    p_video_id: safeVideoId,
  })
  if (!accessError && access === 'student_required') return res.status(403).json({ error: 'Student access required' })
  if (!accessError && access === 'unavailable') return res.status(404).json({ error: 'Video is not available' })
  if (!accessError && access === 'enrollment_required') return res.status(403).json({ error: 'Not enrolled in this course' })
  if (accessError || access !== 'allowed') {
    console.error('Course access verification failed', { code: accessError?.code })
    return res.status(500).json({ error: 'Failed to verify course access' })
  }

  // توليد توكن Bunny Stream موقّع محليًا
  const LIBRARY_ID = process.env.BUNNY_STREAM_LIBRARY_ID
  const TOKEN_KEY = process.env.BUNNY_STREAM_TOKEN_KEY
  if (!LIBRARY_ID || !TOKEN_KEY) return res.status(500).json({ error: 'Bunny Stream not configured' })

  // Keep diagnostics for compatible clients and explicit web checks. The web
  // player normally starts as soon as the access check passes.
  const BUNNY_API_KEY = process.env.BUNNY_STREAM_API_KEY
  if (BUNNY_API_KEY && req.body?.fastStart !== true) {
    try {
      const bunnyRes = await fetch(`https://video.bunnycdn.com/library/${LIBRARY_ID}/videos/${encodeURIComponent(safeVideoId)}`, {
        headers: { AccessKey: BUNNY_API_KEY, accept: 'application/json' },
        signal: AbortSignal.timeout(1_500),
      })

      if (bunnyRes.status === 404) {
        console.error('Bunny video missing', { libraryId: LIBRARY_ID, videoId: safeVideoId })
        return res.status(404).json({
          error: 'الفيديو مش موجود في مكتبة Bunny — راجع رقم الفيديو في لوحة الإدارة أو رقم المكتبة في إعدادات السيرفر',
        })
      }

      if (bunnyRes.ok) {
        const video: any = await bunnyRes.json()
        // status: 0 queued · 1 processing · 2 encoding · 3 finished · 4 resolution finished · 5 failed
        if (video?.status === 5) {
          console.error('Bunny video failed encoding', { libraryId: LIBRARY_ID, videoId: safeVideoId })
          return res.status(409).json({ error: 'الفيديو فشل في المعالجة على Bunny — لازم يترفع تاني' })
        }
        if (typeof video?.status === 'number' && video.status < 3) {
          return res.status(409).json({ error: 'الفيديو لسه بيتعالج على Bunny، جرّب بعد شوية' })
        }
      } else if (bunnyRes.status === 401 || bunnyRes.status === 402 || bunnyRes.status === 403) {
        // حساب Bunny موقوف (انتهاء الفترة التجريبية أو رصيد صفر) — المكتبة بترفض أي طلب.
        console.error('Bunny account/library access denied', { libraryId: LIBRARY_ID, status: bunnyRes.status })
        return res.status(503).json({
          error: 'خدمة الفيديو متوقفة مؤقتًا من مزوّد البث (حساب Bunny محتاج تفعيل/شحن). الدروس محفوظة وهترجع فور تفعيل الحساب.',
        })
      }
    } catch (probeError) {
      if (!(probeError instanceof DOMException && probeError.name === 'TimeoutError')) {
        console.error('Bunny video probe failed')
      }
    }
  }

  try {
    const expires = Math.floor(Date.now() / 1000) + 60 * 60 // صالح لبدء جلسة المشاهدة لمدة ساعة
    const hashSource = `${TOKEN_KEY}${safeVideoId}${expires}`
    const signedToken = crypto.createHash('sha256').update(hashSource).digest('hex')

    return res.status(200).json({
      libraryId: LIBRARY_ID,
      token: signedToken,
      expires,
    })
  } catch (err: any) {
    console.error('Bunny token error:', err)
    return res.status(500).json({ error: 'Failed to get video token' })
  }
}
