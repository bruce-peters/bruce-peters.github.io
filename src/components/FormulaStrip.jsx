import { useEffect, useLayoutEffect, useRef, useState } from 'react'

// A graph's real formulas (from src/data/desmos-strip.json, written by
// `npm run fetch:desmos`) typeset with KaTeX and scrolling sideways forever.
// KaTeX loads only when the first strip mounts, so it stays out of the main
// bundle. The run is drawn twice and slid by exactly one copy's width, so the
// loop has no seam; its duration comes from that width, so every tile scrolls
// at the same speed whatever its formulas' length.
const SPEED = 28 // px per second
const REDUCE =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

let katexPromise = null
function loadKatex() {
  katexPromise ??= Promise.all([
    import('katex'),
    import('katex/dist/katex.min.css'),
  ]).then(([m]) => m.default)
  return katexPromise
}

export default function FormulaStrip({ formulas }) {
  const [html, setHtml] = useState(null)
  const copyRef = useRef(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    let live = true
    loadKatex().then(katex => {
      if (!live) return
      setHtml(formulas.map(f => katex.renderToString(f, { throwOnError: false, output: 'html' })))
    })
    return () => { live = false }
  }, [formulas])

  useLayoutEffect(() => {
    if (html && copyRef.current) setWidth(copyRef.current.offsetWidth)
  }, [html])

  const copy = (ref) => (
    <span ref={ref} className="inline-flex items-center shrink-0" aria-hidden={ref ? undefined : true}>
      {html?.map((h, i) => (
        <span key={i} className="pr-10" dangerouslySetInnerHTML={{ __html: h }} />
      ))}
    </span>
  )

  return (
    <div
      className="relative overflow-hidden h-[22px] text-[12px] text-dim [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]"
      aria-label="formulas from the graph"
    >
      {html && (
        <div
          className="absolute left-0 top-1/2 flex whitespace-nowrap -translate-y-1/2"
          style={{
            '--strip-w': `${width}px`,
            // keyframes live in index.css; reduced motion leaves the strip still
            animation: width && !REDUCE ? `formula-scroll ${width / SPEED}s linear infinite` : 'none',
          }}
        >
          {copy(copyRef)}
          {copy(null)}
        </div>
      )}
    </div>
  )
}
