import { useEffect, useRef, type PointerEvent } from 'react'
import { Eraser, Undo2 } from 'lucide-react'

type Point = [number, number]
type Stroke = Point[]
export type ScratchDraft = { notes: string; strokes: Stroke[] }
export const emptyScratchDraft: ScratchDraft = { notes: '', strokes: [] }

const width = 1000
const height = 520

function drawStroke(context: CanvasRenderingContext2D, points: Stroke) {
  if (!points.length) return
  context.strokeStyle = '#44206c'
  context.fillStyle = '#44206c'
  context.lineWidth = 3
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  if (points.length === 1) {
    context.arc(points[0][0] * width, points[0][1] * height, 1.5, 0, Math.PI * 2)
    context.fill()
    return
  }
  context.moveTo(points[0][0] * width, points[0][1] * height)
  for (const [x, y] of points.slice(1)) context.lineTo(x * width, y * height)
  context.stroke()
}

export default function QuestionScratchpad({ draft, onChange }: { draft: ScratchDraft; onChange: (draft: ScratchDraft) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const live = useRef<Stroke>([])
  const pointer = useRef<number | null>(null)

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, width, height)
    draft.strokes.forEach((stroke) => drawStroke(context, stroke))
  }, [draft.strokes])

  function point(event: PointerEvent<HTMLCanvasElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect()
    const unit = (value: number) => Math.round(Math.max(0, Math.min(value, 1)) * 1000) / 1000
    return [unit((event.clientX - rect.left) / rect.width), unit((event.clientY - rect.top) / rect.height)]
  }

  function start(event: PointerEvent<HTMLCanvasElement>) {
    if (pointer.current !== null || event.button !== 0 || draft.strokes.length >= 160) return
    pointer.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
    live.current = [point(event)]
    const context = event.currentTarget.getContext('2d')
    if (context) drawStroke(context, live.current)
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerId !== pointer.current || live.current.length >= 1200) return
    const next = point(event)
    const context = event.currentTarget.getContext('2d')
    if (context) drawStroke(context, [live.current[live.current.length - 1], next])
    live.current.push(next)
  }

  function finish(event: PointerEvent<HTMLCanvasElement>) {
    if (event.pointerId !== pointer.current) return
    pointer.current = null
    onChange({ ...draft, strokes: [...draft.strokes, live.current] })
    live.current = []
  }

  return (
    <div className="mt-4 grid gap-3 rounded-2xl border border-purple-100 bg-purple-50/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold text-brand-navy">مسودة السؤال</h3>
        <div className="flex items-center gap-3 text-sm font-semibold text-brand-purple">
          <button type="button" className="inline-flex items-center gap-1 disabled:opacity-40" disabled={!draft.strokes.length} onClick={() => onChange({ ...draft, strokes: draft.strokes.slice(0, -1) })}><Undo2 size={16} aria-hidden="true" /> تراجع</button>
          <button type="button" className="inline-flex items-center gap-1 disabled:opacity-40" disabled={!draft.strokes.length} onClick={() => onChange({ ...draft, strokes: [] })}><Eraser size={16} aria-hidden="true" /> مسح الرسم</button>
        </div>
      </div>
      <canvas ref={canvas} width={width} height={height} className="aspect-[25/13] w-full touch-none rounded-xl border border-purple-200 bg-white [background-image:radial-gradient(#ded6ea_1px,transparent_1px)] [background-size:16px_16px]"
        aria-label="مساحة الرسم" onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
      <textarea aria-label="ملاحظات مسودة السؤال" maxLength={3000} className="min-h-20 rounded-xl border border-purple-200 bg-white p-3 text-brand-navy" placeholder="اكتب خطوات الحل هنا…" value={draft.notes} onChange={(event) => onChange({ ...draft, notes: event.target.value })} />
    </div>
  )
}
