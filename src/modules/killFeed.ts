/**
 * Real-Event-Only Kill Feed (Confirmed Eliminations Only)
 *
 * Strictly enforces:
 * - Only confirmed eliminations (`kind === 'elimination'`) appear in the Kill Feed HUD.
 * - Exact format: `Actor Name → Target Name` (e.g. `Player → Raju`, `SI Ravi Gowda → Player`).
 * - Deduplicates repeated elimination events for the same target within a short window.
 * - Zero fake kills, zero hit/damage spam.
 */

export type KillFeedKind = 'elimination' | 'arrest' | 'escape' | 'chase' | 'vehicle'

export interface KillFeedEntry {
  id: number
  kind: KillFeedKind
  actor: string
  target?: string
  detail: string
  createdAt: number
  dedupKey?: string
}

const MAX_FEED_ENTRIES = 5
const ENTRY_LIFETIME_MS = 7500
const DEDUP_WINDOW_MS = 3500

let _nextId = 1
let _entries: KillFeedEntry[] = []
const _recentElimKeys = new Map<string, number>()
const _listeners = new Set<(list: KillFeedEntry[]) => void>()

function prune(now = Date.now()): KillFeedEntry[] {
  const next = _entries.filter((e) => now - e.createdAt < ENTRY_LIFETIME_MS)
  if (next.length !== _entries.length) _entries = next
  for (const [k, ts] of _recentElimKeys) {
    if (now - ts > DEDUP_WINDOW_MS) _recentElimKeys.delete(k)
  }
  return _entries
}

function notify(): void {
  const snap = [...prune()]
  _listeners.forEach((fn) => fn(snap))
}

export function emitKillFeedEvent(params: {
  kind: KillFeedKind
  actor: string
  target?: string
  detail: string
  dedupKey?: string
}): void {
  const now = Date.now()
  if (params.kind === 'elimination') {
    const key = params.dedupKey ?? `${params.actor}|${params.target ?? ''}`
    const prev = _recentElimKeys.get(key)
    if (prev && now - prev < DEDUP_WINDOW_MS) return
    _recentElimKeys.set(key, now)
  }

  const entry: KillFeedEntry = {
    id: _nextId++,
    kind: params.kind,
    actor: params.actor,
    target: params.target,
    detail: params.detail,
    createdAt: now,
    dedupKey: params.dedupKey,
  }
  _entries = [entry, ...prune(now)].slice(0, MAX_FEED_ENTRIES)
  notify()
}

/** Convenience helper strictly for confirmed eliminations (`Actor → Target`). */
export function emitElimination(
  actor: string,
  target: string,
  detail = '',
  dedupKey?: string,
): void {
  emitKillFeedEvent({
    kind: 'elimination',
    actor: actor.trim() || 'Unknown',
    target: target.trim() || 'Unknown',
    detail,
    dedupKey: dedupKey ?? `elim:${actor}:${target}`,
  })
}

export function getKillFeedEvents(): KillFeedEntry[] {
  return [...prune()]
}

/** Returns strictly confirmed elimination entries for the on-screen Kill Feed HUD. */
export function getEliminationFeedEvents(): KillFeedEntry[] {
  return prune().filter((e) => e.kind === 'elimination' && Boolean(e.target))
}

export function clearKillFeed(): void {
  _entries = []
  _recentElimKeys.clear()
  notify()
}

export function subscribeKillFeed(fn: (list: KillFeedEntry[]) => void): () => void {
  _listeners.add(fn)
  fn(getKillFeedEvents())
  return () => {
    _listeners.delete(fn)
  }
}

export function subscribeEliminationFeed(fn: (list: KillFeedEntry[]) => void): () => void {
  const wrap = () => fn(getEliminationFeedEvents())
  _listeners.add(wrap)
  wrap()
  return () => {
    _listeners.delete(wrap)
  }
}
