import { useState, useRef, useCallback, useLayoutEffect, useEffect } from 'react'
import { PROJECTS } from '../data/projects.js'

const mainProjects = PROJECTS.filter(p => !p.isArchive)

// Stretch timing: the pill reaches over to the new dot, then pulls its tail in.
// Ease in and out (not a front-loaded ease-out) so the first frames of each
// phase show motion instead of a jump.
const EASE = 'cubic-bezier(0.65,0,0.35,1)'
const REACH_MS = 260
const SETTLE_MS = 340
const MOVE = (ms) => ['top', 'height', 'left', 'width'].map(p => `${p} ${ms}ms ${EASE}`).join(', ')
const archiveWorks = PROJECTS.filter(p => p.isArchive)

export default function DotRail({ activeIndex, goToIndex }) {
  const [hoveredIndex, setHoveredIndex] = useState(null)
  const dotRefs = useRef({})
  const markRefs = useRef({})
  const railRef = useRef(null)
  const pillRef = useRef(null)
  const lastBox = useRef(null)
  const settleTimer = useRef(null)

  // Stretch: one green pill marks the active dot. On a change it first grows
  // to span the old and new dots, then shrinks onto the new one, so the marker
  // reads as moving along the rail. Positions are measured from the dots, so
  // the main and archive dots (different sizes and gaps) both work.
  useLayoutEffect(() => {
    const rail = railRef.current, pill = pillRef.current
    const dot = markRefs.current[activeIndex]
    if (!rail || !pill || !dot) return
    const r = rail.getBoundingClientRect(), d = dot.getBoundingClientRect()
    const size = d.width + 2
    const box = {
      left: d.left - r.left + d.width / 2 - size / 2,
      top: d.top - r.top + d.height / 2 - size / 2,
      size,
    }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const place = (b, top, height) => Object.assign(pill.style, {
      left: `${b.left}px`, width: `${b.size}px`, top: `${top}px`, height: `${height}px`,
    })
    clearTimeout(settleTimer.current)
    if (!lastBox.current || reduce) {
      pill.style.transition = 'none'
      place(box, box.top, box.size)
    } else {
      // Start from where the pill is drawn right now, so a change that lands
      // mid-animation (fast scrolling) carries on instead of jumping.
      const p = pill.getBoundingClientRect()
      const curTop = p.top - r.top, curBottom = curTop + p.height
      const top = Math.min(curTop, box.top)
      const bottom = Math.max(curBottom, box.top + box.size)
      pill.style.transition = MOVE(REACH_MS)
      place(box, top, bottom - top)
      settleTimer.current = setTimeout(() => {
        pill.style.transition = MOVE(SETTLE_MS)
        place(box, box.top, box.size)
      }, REACH_MS)
    }
    lastBox.current = box
  }, [activeIndex])
  useEffect(() => () => clearTimeout(settleTimer.current), [])

  const handleMouseMove = useCallback((e) => {
    const mouseY = e.clientY
    let closestIndex = null
    let closestDist = Infinity

    Object.entries(dotRefs.current).forEach(([idx, el]) => {
      if (!el) return
      const rect = el.getBoundingClientRect()
      const dotCenterY = rect.top + rect.height / 2
      const dist = Math.abs(mouseY - dotCenterY)
      if (dist < closestDist) {
        closestDist = dist
        closestIndex = parseInt(idx)
      }
    })

    setHoveredIndex(closestIndex)
  }, [])

  const handleMouseLeave = useCallback(() => {
    setHoveredIndex(null)
  }, [])

  return (
    <div
      ref={railRef}
      className="fixed right-0 top-1/2 -translate-y-1/2 z-20 flex flex-col items-end gap-3.5 pr-7 pl-10 py-6"
      style={{ pointerEvents: 'none' }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* The rail is as wide as its longest hidden label, which reaches over
          the right-hand cards. Only the dots, shown labels and this strip along
          the edge take the pointer, so the cards under the rail stay clickable. */}
      <div aria-hidden="true" className="absolute top-0 bottom-0 right-0 w-16 -z-10" style={{ pointerEvents: 'auto' }} />

      {/* The stretching marker (see the layout effect above) */}
      <span
        ref={pillRef}
        aria-hidden="true"
        className="absolute rounded-full bg-accent z-10"
        style={{
          pointerEvents: 'none',
          boxShadow: '0 0 12px #57d36a',
          willChange: 'top, height',
        }}
      />

      {/* Main projects */}
      {mainProjects.map((p) => {
        const i = PROJECTS.indexOf(p)
        const isActive = i === activeIndex
        const isHovered = hoveredIndex === i && !isActive
        const showLabel = isActive || isHovered
        const label = p.isOverview ? 'Intro' : p.label.split('·')[0].trim()

        return (
          <div
            key={p.id}
            ref={el => { dotRefs.current[i] = el }}
            onClick={() => goToIndex(i)}
            className="flex items-center gap-3 cursor-pointer"
            style={{ color: isActive ? '#f4f0e8' : isHovered ? '#cbc6bc' : '#9a958b' }}
          >
            <span
              className="font-mono text-[9px] tracking-[0.2em] uppercase whitespace-nowrap text-right transition-all duration-[200ms]"
              style={{
                pointerEvents: showLabel ? 'auto' : 'none',
                opacity: showLabel ? 1 : 0,
                transform: showLabel ? 'translateX(0)' : 'translateX(6px)',
              }}
            >
              {label}
            </span>
            <span
              ref={el => { markRefs.current[i] = el }}
              className="w-2 h-2 rounded-full border flex-shrink-0 transition-all duration-[200ms]"
              style={{
                pointerEvents: 'auto',
                background: isHovered ? 'rgba(87,211,106,0.25)' : 'transparent',
                borderColor: isHovered ? '#57d36a' : '#9a958b',
                transform: isHovered ? 'scale(1.1)' : 'scale(1)',
                boxShadow: isHovered ? '0 0 6px rgba(87,211,106,0.4)' : 'none',
              }}
            />
          </div>
        )
      })}

      {/* Separator */}
      <div className="w-3.5 h-px self-end" style={{ background: 'rgba(154,149,139,0.2)' }} />

      {/* Archive works */}
      <div className="flex flex-col gap-1.5 items-end">
        {archiveWorks.map((p) => {
          const i = PROJECTS.indexOf(p)
          const isActive = i === activeIndex
          const isHovered = hoveredIndex === i && !isActive

          return (
            <div
              key={p.id}
              ref={el => { dotRefs.current[i] = el }}
              onClick={() => goToIndex(i)}
              className="flex items-center gap-3 cursor-pointer"
            >
              {/* Label pops out to the left */}
              <span
                className="font-mono text-[8px] tracking-[0.18em] uppercase whitespace-nowrap text-right transition-all duration-[200ms]"
                style={{
                  pointerEvents: isActive || isHovered ? 'auto' : 'none',
                  color: isActive ? '#57d36a' : '#9a958b',
                  opacity: isActive || isHovered ? 1 : 0,
                  transform: isActive || isHovered ? 'translateX(0)' : 'translateX(6px)',
                }}
              >
                {p.title}
              </span>
              <span
                ref={el => { markRefs.current[i] = el }}
                className="transition-all duration-200 flex-shrink-0"
                style={{
                  pointerEvents: 'auto',
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: isHovered ? 'rgba(87,211,106,0.3)' : '#1d1d21',
                  border: `1px solid ${isHovered ? '#57d36a' : '#34343a'}`,
                  boxShadow: isHovered ? '0 0 4px rgba(87,211,106,0.35)' : 'none',
                  transform: isHovered && !isActive ? 'scale(1.2)' : 'scale(1)',
                }}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
