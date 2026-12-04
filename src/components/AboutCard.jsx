import useInView from '../hooks/useInView.js'
import TechLogo from './TechLogo.jsx'
import GitHubStats from './GitHubStats.jsx'

// The About card — a richer variant of ProjectCard. Keeps the same glass shell
// and glass-settle entrance, but adds an identity band (optional portrait +
// name/now), a human-voice headline, the language-chip row, a stat grid, and
// the CTAs. The 3D `buildAbout()` companion only adds the portrait.

// Secondary CTA — filled ink pill, medium weight, dimmer text. Sits beside the
// solid green primary without competing with it; warms to cream + a faint
// green edge on hover.
const SECONDARY_BTN =
  'inline-flex items-center gap-1.5 whitespace-nowrap font-mono font-medium text-[12.5px] leading-4 tracking-[0.02em] rounded-full px-4 py-2.5 bg-ink-700 border border-line text-cream-dim transition-colors duration-200 hover:text-fg hover:border-accent/50 hover:bg-ink-600 no-underline'

export default function AboutCard({ project, side, onViewWork }) {
  const [ref, inView] = useInView()
  const reduce =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const shown = inView || reduce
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
      {/* Identity band — name / now. The portrait lives in the 3D scene
          (buildAbout's centerpiece), not here. */}
      <div className="mb-5">
        <p className="font-display font-extrabold text-[25px] leading-none tracking-[-0.02em] m-0 mb-2.5 text-fg">
          {project.name}
        </p>
        <p className="font-mono text-[11px] text-dim2 m-0">
          {/* Status as a shell prompt: path, prompt, value, caret. */}
          <span>
            <span className="text-accent">~/now</span> <span className="text-dim2">$</span>{' '}
            <span className="text-cream-dim">{project.now}</span>
            <span
              aria-hidden="true"
              className="inline-block h-[11px] w-[6px] ml-1 translate-y-[1px] bg-accent motion-safe:animate-caret"
            />
          </span>
        </p>
      </div>

      {/* Headline — human voice; <em> renders accent green, upright */}
      <h2
        className="font-display font-extrabold text-[clamp(28px,3.4vw,40px)] leading-[1.0] tracking-[-0.02em] text-fg m-0 mb-4 text-balance [&_em]:not-italic [&_em]:text-accent"
        dangerouslySetInnerHTML={{ __html: project.headline }}
      />

      {/* Bio */}
      <p className="text-[14.5px] leading-[1.6] text-cream-dim m-0 mb-5">
        {project.desc}
      </p>

      {/* Tech stack — a bare row, same as ProjectCard */}
      {project.tags?.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-2 mb-5">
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

      {/* GitHub contribution heatmap — live evidence under the stats */}
      <GitHubStats />

      {/* 4-stat grid — only the lead stat is accent green */}
      <div className="flex flex-wrap gap-2.5 mb-6 mt-5">
        {project.stats.map(([v, l], i) => (
          <div
            key={l}
            className="flex-1 min-w-[100px] border border-line rounded-[14px] px-[18px] py-4 bg-[rgba(22,22,25,0.66)] backdrop-blur-sm"
          >
            <div
              className={`font-display font-extrabold text-[clamp(26px,3vw,34px)] leading-none tracking-[-0.02em] ${i === 0 ? 'text-accent' : 'text-fg'}`}
            >
              {v}
            </div>
            <div className="font-mono text-[11px] text-dim2 mt-2">
              {l}
            </div>
          </div>
        ))}
      </div>

      {/* Actions */}
      {/* Actions — one row. The solid green pill is the only primary; the two
          secondaries are quieter filled-ink pills so they read as a pair. */}
      <div className="flex gap-2 flex-wrap items-center">
        <button
          onClick={() => onViewWork?.()}
          className="inline-flex items-center gap-2 whitespace-nowrap font-mono font-bold text-[13px] leading-4 tracking-[0.02em] rounded-full px-5 py-2.5 bg-accent text-bg transition-shadow duration-200 hover:shadow-[0_0_0_1px_rgba(87,211,106,0.4),0_8px_32px_rgba(87,211,106,0.35)] border border-accent cursor-pointer after:content-['→']"
        >
          view work
        </button>
        <a
          href="mailto:brucebpeters12@gmail.com"
          className={SECONDARY_BTN}
        >
          get in touch
        </a>
        <a
          href="/resume.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className={SECONDARY_BTN}
        >
          résumé <span className="text-accent">↓</span>
        </a>
      </div>
    </div>
  )
}
