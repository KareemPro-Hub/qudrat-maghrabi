import { useEffect, useRef, useState } from 'react'

const BUNNY_ORIGIN = 'https://iframe.mediadelivery.net'
const PLAYER_STARTUP_WINDOW = 8_000

export function isBunnyPlayerOrigin(origin: string) {
  return origin === BUNNY_ORIGIN || origin === 'https://player.mediadelivery.net'
}

export function warmBunnyPlayerConnection() {
  if (document.head.querySelector(`link[rel="preconnect"][href="${BUNNY_ORIGIN}"]`)) return
  const connection = document.createElement('link')
  connection.rel = 'preconnect'
  connection.href = BUNNY_ORIGIN
  document.head.append(connection)
}

async function requestPlayback(videoId: string, courseId: string, sessionToken: string, signal: AbortSignal, fastStart: boolean) {
  const response = await fetch('/api/bunny-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
    body: JSON.stringify({ videoId, courseId, fastStart }),
    signal,
  })
  const data = await response.json()
  return { response, data }
}

export function useBunnyPlayback(videoId: string, courseId: string, sessionToken: string) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [src, setSrc] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!videoId || !courseId || !sessionToken) return
    const controller = new AbortController()
    let ready = false
    let diagnosisTimer: ReturnType<typeof setTimeout> | undefined

    setSrc('')
    setError('')
    warmBunnyPlayerConnection()

    function onMessage(event: MessageEvent) {
      if (!isBunnyPlayerOrigin(event.origin) || event.source !== frameRef.current?.contentWindow) return
      try {
        const payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
        if (payload?.event === 'ready') {
          ready = true
          clearTimeout(diagnosisTimer)
        }
      } catch {
        // Ignore messages outside the player protocol.
      }
    }
    window.addEventListener('message', onMessage)

    async function diagnose() {
      try {
        const { response, data } = await requestPlayback(videoId, courseId, sessionToken, controller.signal, false)
        if (!ready && !controller.signal.aborted && [404, 409, 503].includes(response.status) && typeof data.error === 'string') {
          setSrc('')
          setError(data.error)
        }
      } catch {
        // A stalled diagnostic must not stop the embedded player.
      }
    }

    const requestTimer = setTimeout(() => {
      controller.abort()
      setError('استغرق تجهيز الفيديو وقتًا طويلًا. جرّب إعادة المحاولة.')
    }, 10_000)

    void requestPlayback(videoId, courseId, sessionToken, controller.signal, true)
      .then(({ response, data }) => {
        if (controller.signal.aborted) return
        if (!response.ok || !data.token || !data.libraryId || !data.expires) {
          throw new Error(typeof data.error === 'string' ? data.error : 'تعذّر تحميل الفيديو')
        }
        const embed = new URL(`/embed/${encodeURIComponent(data.libraryId)}/${encodeURIComponent(videoId)}`, BUNNY_ORIGIN)
        embed.search = new URLSearchParams({ token: data.token, expires: String(data.expires), preload: 'true' }).toString()
        setSrc(embed.href)
        diagnosisTimer = setTimeout(() => { if (!ready) void diagnose() }, PLAYER_STARTUP_WINDOW)
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'تعذّر تحميل الفيديو')
      })
      .finally(() => clearTimeout(requestTimer))

    return () => {
      controller.abort()
      clearTimeout(requestTimer)
      clearTimeout(diagnosisTimer)
      window.removeEventListener('message', onMessage)
    }
  }, [videoId, courseId, sessionToken, attempt])

  return { frameRef, src, error, loading: !src && !error, retry: () => setAttempt((value) => value + 1) }
}
