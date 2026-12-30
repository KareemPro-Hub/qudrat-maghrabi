import { useRef } from 'react'

export default function VerbalQuestionImage({ src }: { src: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" className="block w-full cursor-zoom-in" onClick={() => dialog.current?.showModal()}>
        <img src={src} alt="صورة السؤال" loading="lazy" className="mx-auto w-full object-contain" />
        <span className="block py-2 text-sm font-bold text-brand-purple">تكبير السؤال</span>
      </button>
      <dialog ref={dialog} className="m-auto max-h-[95dvh] w-[96vw] max-w-none rounded-xl bg-white backdrop:bg-black/70">
        <button type="button" className="sticky top-0 z-10 block w-full bg-brand-purple p-3 font-bold text-white"
          onClick={() => dialog.current?.close()}>العودة للسؤال</button>
        <div className="overflow-auto" dir="rtl">
          <img src={src} alt="السؤال بالحجم الكبير" loading="lazy" className="w-full min-w-[940px] max-w-none" />
        </div>
      </dialog>
    </>
  )
}
