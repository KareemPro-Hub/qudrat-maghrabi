import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { useBunnyPlayback } from '../hooks/useBunnyPlayback'

const EXPLANATION_WM_SPOTS = [
  { top: '8%', left: '6%' },
  { top: '8%', left: '58%' },
  { top: '78%', left: '58%' },
  { top: '78%', left: '6%' },
] as const

type PlayerProps = { videoId: string; courseId: string; sessionToken: string; watermark: string; title?: string }

export function ExplanationVideoPlayer({ videoId, courseId, sessionToken, watermark, title = 'فيديو شرح الإجابة' }: PlayerProps) {
  const { frameRef, loading, error, src, retry } = useBunnyPlayback(videoId, courseId, sessionToken)
  // نفس علامة مشغّل الدرس: بتتنقّل بين أربع زوايا كل 12 ثانية عشان ما تتقصّش من الصورة.
  const [wmSpot, setWmSpot] = useState(0)

  useEffect(() => {
    if (!watermark) return
    const timer = setInterval(() => setWmSpot((spot) => (spot + 1) % 4), 12000)
    return () => clearInterval(timer)
  }, [watermark])

  return (
    <div className="relative w-full bg-black" style={{ aspectRatio: '16/9' }}>
      {loading && (
        <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-sm font-bold text-white">
          <div aria-hidden="true" className="w-9 h-9 rounded-full border-4 border-brand-pink border-t-transparent animate-spin" />
          جاري تجهيز الفيديو…
        </div>
      )}
      {error && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-5 text-center text-red-400 font-bold">
          <p>{error}</p>
          <button className="btn-primary" type="button" onClick={retry}>إعادة المحاولة</button>
        </div>
      )}
      {src && !error && (
        <>
          <iframe
            ref={frameRef}
            title={title}
            src={src}
            style={{ border: 0, position: 'absolute', inset: 0, width: '100%', height: '100%' }}
            allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
          {watermark && (
            <span
              aria-hidden
              style={{
                position: 'absolute',
                ...EXPLANATION_WM_SPOTS[wmSpot],
                pointerEvents: 'none',
                userSelect: 'none',
                color: 'rgba(255,255,255,.42)',
                fontSize: 12,
                fontWeight: 700,
                textShadow: '0 1px 3px rgba(0,0,0,.85)',
                whiteSpace: 'nowrap',
                transition: 'top .8s ease, left .8s ease',
                zIndex: 5,
              }}
            >
              {watermark}
            </span>
          )}
        </>
      )}
    </div>
  )
}

export default function ExplanationVideo({ onClose, ...player }: PlayerProps & { onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-black rounded-2xl overflow-hidden relative">
        <button onClick={onClose} aria-label="إغلاق الفيديو" className="absolute top-3 left-3 z-10 bg-white/20 hover:bg-white/40 rounded-full p-1.5 text-white transition-colors">
          <X size={18} />
        </button>
        <ExplanationVideoPlayer {...player} />
      </div>
    </div>
  )
}
