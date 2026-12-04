import useInView from '../hooks/useInView.js'
import TechLogo from './TechLogo.jsx'
import { siGithub } from 'simple-icons'
import ScreenshotGallery from './ScreenshotGallery.jsx'
import AnatomyPlate from './AnatomyPlate.jsx'

// In-flow project card for the scrolling-page layout. Sits in a side column over
// the fixed 3D background; the background frames the matching project as it scrolls in.
export default function ProjectCard({ project, side, onExternalLink }) {
  if (!project) return null
  const [ref, inView] = useInView()
  const reduce =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const shown = inView || reduce

  // Glass settle: the card focuses in from a slight blur + scale, drifting up
  // and sliding in from its own side so the entrance echoes the alternating layout.
  const slideX = side === 'right' ? 24 : -24

  return (
    <div
      ref={ref}
      className="relative overflow-hidden border border-line rounded-[14px] px-7 py-6 shadow-2xl"
      style={{
        background: 'rgba(22,22,25,0.82)',
        backdropFilter: 'blur(22px) saturate(1.2)',
        WebkitBackdropFilter: 'blur(22px) saturate(1.2)',
        opacity: shown ? 1 : 0,
        transform: shown
          ? 'translate3d(0, 0, 0)'
          : `translate3d(${slideX * 0.5}px, 14px, 0)`,
        transition: reduce
          ? 'none'
          : 'opacity 380ms cubic-bezier(0.22,1,0.36,1), transform 460ms cubic-bezier(0.22,1,0.36,1)',
        willChange: 'opacity, transform',
      }}
    >
      {/* Anatomy banner: a live figure of how the project works */}
      {project.anatomy && (
        <div className="-mx-7 -mt-6 mb-4 overflow-hidden border-b border-line">
          <AnatomyPlate id={project.anatomy} heading={project.title} />
        </div>
      )}

      {/* Screenshot banner — archive cards carry their imagery in the DOM
          (the main project cards are rendered in the 3D scene instead).
          Works with several screenshots get a swipeable gallery instead. */}
      {project.isArchive && project.images?.length > 1 ? (
        <ScreenshotGallery images={project.images} title={project.title} />
      ) : project.isArchive && project.image && (
        <div className="-mx-7 -mt-6 mb-4 overflow-hidden border-b border-line">
          <img
            src={project.image}
            alt={`${project.title} screenshot`}
            loading="lazy"
            className="block w-full h-40 object-cover"
          />
        </div>
      )}

      {/* Kicker — role on the left, year on the right, quiet lowercase mono.
          `kicker` says only what the title under it doesn't (the role); the
          longer `label` stays for the dot rail and the resume view. Archive
          cards skip it: every one would just say "archive". */}
      <div className="font-mono mb-3 flex justify-between items-baseline gap-3 text-[11px] tracking-[0.04em] leading-[1.5]">
        <span className="min-w-0 text-dim">{project.isArchive ? '' : (project.kicker ?? project.label)}</span>
        {project.year && (
          <span className="text-dim2 whitespace-nowrap lowercase">{project.year}</span>
        )}
      </div>

      {/* Title */}
      <h2 className="font-display font-bold text-[clamp(28px,3.4vw,38px)] m-0 mb-3 leading-[1.04] tracking-[-0.02em] text-fg">
        {project.title}
      </h2>

      {/* Description — human voice, so it inherits Bricolage from body */}
      <p className="text-[14.5px] leading-[1.55] text-cream-dim m-0 mb-4 last:mb-0">
        {project.desc}
      </p>

      {/* Tech stack — a bare row: logo (or phoneme dot) + lowercase name, no pill */}
      {project.tags?.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-2 mb-4 last:mb-0">
          {project.tags.map(t => (
            <span
              key={t}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] lowercase text-dim"
            >
              <TechLogo label={t} />
              {t}
            </span>
          ))}
        </div>
      )}

      {/* Stats — bordered readout boxes (/bp/ .stat spec); only the lead stat
          carries the accent, the rest stay cream so one number leads the eye */}
      {project.stats?.length > 0 && (
        <div className="flex flex-wrap gap-2.5 mb-4 last:mb-0">
          {project.stats.map(([val, lbl], i) => (
            <div
              key={lbl}
              className="flex-1 min-w-[92px] border border-line rounded-[14px] px-4 py-3 bg-[rgba(22,22,25,0.66)] backdrop-blur-sm"
            >
              <div
                className={`font-display font-extrabold text-[clamp(22px,2.6vw,28px)] leading-none tracking-[-0.02em] ${i === 0 ? 'text-accent' : 'text-fg'}`}
              >
                {val}
              </div>
              <div className="font-mono text-[11px] text-dim2 mt-2">
                {lbl}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Actions — primary green pill + ghost pill (/bp/ .btn spec): mono 13px,
          pill radius, glow + lift on hover */}
      {(project.cta || project.repo) && (
        <div className="flex items-center gap-3 flex-wrap">
          {project.cta && (
            <button
              onClick={() => onExternalLink?.(project.cta.href)}
              className="inline-flex items-center gap-2 font-mono font-bold text-[13px] tracking-[0.02em] text-bg bg-accent rounded-full px-[22px] py-2.5 transition-shadow duration-200 hover:shadow-[0_0_0_1px_rgba(87,211,106,0.4),0_8px_32px_rgba(87,211,106,0.35)] border-0 cursor-pointer after:content-['→']"
            >
              {project.cta.label}
            </button>
          )}
          {project.repo && (
            <button
              onClick={() => onExternalLink?.(project.repo)}
              className="inline-flex items-center gap-2 font-mono font-bold text-[13px] tracking-[0.02em] text-cream bg-transparent border border-line rounded-full px-[22px] py-2.5 transition-all duration-200 hover:-translate-y-px hover:border-accent hover:text-accent cursor-pointer"
            >
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="currentColor" aria-hidden="true">
                <path d={siGithub.path} />
              </svg>
              GitHub
            </button>
          )}
        </div>
      )}
    </div>
  )
}
