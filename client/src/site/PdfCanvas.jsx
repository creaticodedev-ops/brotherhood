import { useEffect, useRef, useState } from 'react'

/** Lazy PDF page renderer — loads pdfjs only when the reader mounts. */
export const PdfCanvas = ({ url, page, scale, onPages, onError }) => {
  const canvasRef = useRef(null)
  const pdfRef = useRef(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    setReady(false)
    const load = async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
        const task = pdfjs.getDocument({ url, withCredentials: false })
        const pdf = await task.promise
        if (cancelled) {
          pdf.destroy()
          return
        }
        pdfRef.current = pdf
        onPages?.(pdf.numPages)
        setReady(true)
      } catch {
        if (!cancelled) onError?.()
      }
    }
    load()
    return () => {
      cancelled = true
      pdfRef.current?.destroy?.()
      pdfRef.current = null
    }
  }, [url, onPages, onError])

  useEffect(() => {
    const pdf = pdfRef.current
    const canvas = canvasRef.current
    if (!ready || !pdf || !canvas) return undefined
    let cancelled = false
    let renderTask = null
    const draw = async () => {
      try {
        const pdfPage = await pdf.getPage(page)
        if (cancelled) return
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
        const viewport = pdfPage.getViewport({ scale: scale * pixelRatio })
        const context = canvas.getContext('2d', { alpha: false })
        canvas.width = viewport.width
        canvas.height = viewport.height
        canvas.style.width = `${viewport.width / pixelRatio}px`
        canvas.style.height = `${viewport.height / pixelRatio}px`
        renderTask = pdfPage.render({ canvasContext: context, viewport })
        await renderTask.promise
      } catch (error) {
        if (cancelled || error?.name === 'RenderingCancelledException') return
        onError?.()
      }
    }
    draw()
    return () => {
      cancelled = true
      renderTask?.cancel?.()
    }
  }, [ready, page, scale, onError])

  return <canvas ref={canvasRef} className="sp-pdf-canvas" />
}
