import { useMemo, useState } from 'react'
import guideDrivingImg from '../assets/images/guide_driving_controls_1798458590448.jpg'
import guideRoadsImg from '../assets/images/guide_roads_traffic_1798458591383.jpg'
import guideMapImg from '../assets/images/guide_karnataka_map_1798458590968.jpg'
import {
  CONTROL_REFERENCE_ROWS,
  GUIDE_FILTERS,
  searchGuideSections,
  type GuideActionTarget,
  type GuideFilterId,
  type GuideImageKey,
} from '../modules/menuCatalog'

const GUIDE_IMAGES: Record<GuideImageKey, { src: string; gradient: string }> = {
  driving: {
    src: guideDrivingImg,
    gradient: 'from-amber-900/80 via-emerald-950/90 to-slate-950',
  },
  roads: {
    src: guideRoadsImg,
    gradient: 'from-sky-900/80 via-slate-900/90 to-slate-950',
  },
  map: {
    src: guideMapImg,
    gradient: 'from-amber-950/85 via-stone-900/90 to-slate-950',
  },
}

function GuideIllustration({
  imageKey,
  alt,
}: {
  imageKey: GuideImageKey
  alt: string
}) {
  const [failed, setFailed] = useState(false)
  const asset = GUIDE_IMAGES[imageKey]

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-gradient-to-br ${asset.gradient}`}
    >
      {!failed ? (
        <img
          src={asset.src}
          alt={alt}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center px-4 text-center text-xs font-medium text-emerald-100/80">
          {alt}
        </div>
      )}
    </div>
  )
}

export function HelpGuidePanel({
  onAction,
}: {
  onAction: (action: GuideActionTarget['action']) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<GuideFilterId>('all')

  const matches = useMemo(() => searchGuideSections(query, filter), [query, filter])
  const showControlsTable =
    filter === 'all' ||
    filter === 'controls' ||
    filter === 'driving' ||
    query.trim().toLowerCase().includes('control') ||
    query.trim().toLowerCase().includes('key') ||
    query.trim().toLowerCase().includes('mobile') ||
    query.trim().toLowerCase().includes('joystick')

  return (
    <div className="space-y-5">
      {/* Search + Result Summary */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search help: loan, EMI, map, zoom, traffic, delivery, controls, backup..."
              aria-label="Search in-game help guide"
              className="min-h-[44px] w-full rounded-xl border border-white/15 bg-slate-900/90 pl-9 pr-16 text-sm text-white placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2.5 py-1 text-xs font-semibold text-amber-300 hover:bg-white/10"
              >
                Clear
              </button>
            )}
          </div>
          <div className="shrink-0 text-xs font-medium text-slate-300 tabular-nums">
            {matches.length} {matches.length === 1 ? 'topic' : 'topics'}
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Help guide topics">
          {GUIDE_FILTERS.map((f) => {
            const active = filter === f.id
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.id)}
                className={`min-h-[38px] whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/8 text-slate-200 hover:bg-white/14'
                }`}
              >
                {f.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Empty search state */}
      {matches.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-white/5 px-5 py-8 text-center">
          <p className="text-sm font-semibold text-white">No topics matched &ldquo;{query}&rdquo;</p>
          <p className="mt-1 text-xs text-slate-300">
            Try searching for &ldquo;loan&rdquo;, &ldquo;map&rdquo;, &ldquo;traffic&rdquo;, &ldquo;delivery&rdquo;, &ldquo;controls&rdquo;, or &ldquo;save&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setFilter('all')
            }}
            className="mt-4 min-h-[40px] rounded-lg bg-amber-400 px-4 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            Show all help topics
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {matches.map((section) => (
            <article
              key={section.id}
              className="flex flex-col gap-3 rounded-xl border border-white/10 bg-slate-900/75 p-4"
            >
              {section.imageKey && (
                <GuideIllustration
                  imageKey={section.imageKey}
                  alt={section.imageAlt ?? section.title}
                />
              )}

              <div>
                <div className="text-[11px] font-medium text-amber-300/90">{section.path}</div>
                <h3 className="mt-0.5 text-base font-bold text-white">{section.title}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{section.summary}</p>
              </div>

              <ol className="space-y-1.5 text-xs leading-relaxed text-slate-100">
                {section.steps.map((step, i) => (
                  <li key={step} className="flex gap-2.5">
                    <span className="mt-0.5 shrink-0 font-bold text-amber-400 tabular-nums">
                      {i + 1}.
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>

              {section.tips.length > 0 && (
                <div className="border-t border-white/10 pt-2.5 text-[11px] leading-relaxed text-emerald-200/90">
                  {section.tips.map((tip) => (
                    <p key={tip}>Tip: {tip}</p>
                  ))}
                </div>
              )}

              {section.action && (
                <div className="mt-auto pt-1">
                  <button
                    type="button"
                    onClick={() => onAction(section.action!.action)}
                    className="min-h-[42px] w-full rounded-lg bg-white/10 px-3 text-xs font-bold text-amber-300 transition hover:bg-amber-400 hover:text-slate-950"
                  >
                    {section.action.label} →
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Desktop vs Mobile Controls Reference Table */}
      {showControlsTable && (
        <section className="rounded-xl border border-white/10 bg-slate-900/75 p-4">
          <h3 className="text-sm font-bold text-white">Desktop &amp; Mobile Controls Reference</h3>
          <p className="mt-0.5 text-xs text-slate-300">
            Quick lookup for driving, full-screen map, on-foot exploring, and menu shortcuts.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[440px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-white/15 text-amber-300">
                  <th className="py-2 pr-3 font-semibold">Action</th>
                  <th className="py-2 pr-3 font-semibold">Desktop</th>
                  <th className="py-2 font-semibold">Mobile / Touch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8 text-slate-100">
                {CONTROL_REFERENCE_ROWS.map((row) => (
                  <tr key={row.action}>
                    <td className="py-2 pr-3 font-medium text-white">{row.action}</td>
                    <td className="py-2 pr-3 text-slate-200">{row.desktop}</td>
                    <td className="py-2 text-emerald-200/90">{row.mobile}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
