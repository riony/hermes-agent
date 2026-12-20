/**
 * C13 prototype (phase 2) — V1 viewport-window transcript, chunk 5 (measured heights).
 *
 * PROTOTYPE MARKER: branch phase2/v1-viewport-transcript. Not for merge; no test files
 * on this branch. V1_VIEWPORT_WINDOW is a module-level const, DEFAULT OFF: chunk 4
 * flips it to true.
 *
 * The window is an ADDITIVE render constraint: list.tsx still computes the same
 * weightedGroups / budgetCut / rowKeys / rows array (and the backfill, settle-hold,
 * Show earlier triggers and anchor math are untouched). This component only chooses
 * WHICH of the already-built row elements mount: the contiguous slice intersecting
 * the scroll viewport (plus overscan, splitTranscriptWindow) is rendered, and the
 * bands above/below become height-preserving TranscriptPlaceholderRow stand-ins.
 *
 * Heights (chunk 5): mounted TurnRows carry data-row-key (list.tsx); a layout effect
 * measures their real getBoundingClientRect().height into TranscriptRowHeights, and
 * unmeasured rows use the 600 px fallback (the same value as TurnRow's
 * contain-intrinsic-size auto_37.5rem). The window stays INERT until at least one
 * height has been measured, so an unlaid-out environment (jsdom: rects are 0, no
 * heights) mounts exactly what list.tsx asked for, unchanged.
 *
 * No scrollTop writes here: the scroll listener is passive and only mirrors
 * scrollTop/clientHeight into local state to recompute the split.
 */

import { memo, useEffect, useLayoutEffect, useState } from 'react'
import type { ReactElement, ReactNode, RefObject } from 'react'

import { TranscriptPlaceholderRow } from './placeholder-row'
import { createTranscriptRowHeights } from './row-height-cache'
import { splitTranscriptWindow } from './window-split'

/** PROTOTYPE MARKER: default OFF. Chunk 4 flips this to true (its own commit). */
export const V1_VIEWPORT_WINDOW = true

export interface TranscriptWindowRowsProps {
  /** The row elements list.tsx already built (same order, React keys = row keys). */
  rows: readonly ReactNode[]
  /** The transcript scroll viewport element (read-only: scrollTop / clientHeight). */
  scrollRef: RefObject<HTMLElement | null>
  /** Session the row keys belong to; a change resets the height cache. */
  sessionKey: string | null | undefined
}

function rowKeyOf(row: ReactNode, index: number): string {
  const key = (row as ReactElement | null)?.key

  return typeof key === 'string' && key.length > 0 ? key : `row:${index}`
}

export const TranscriptWindowRows = memo(function TranscriptWindowRows({
  rows,
  scrollRef,
  sessionKey
}: TranscriptWindowRowsProps) {
  const [cache, setCache] = useState(() => ({ sessionKey, heights: createTranscriptRowHeights() }))

  if (cache.sessionKey !== sessionKey) {
    setCache({ sessionKey, heights: createTranscriptRowHeights() })
  }

  const [viewport, setViewport] = useState({ scrollTop: 0, height: 0 })
  const [, setMeasureTick] = useState(0)

  useEffect(() => {
    if (!V1_VIEWPORT_WINDOW) {
      return
    }

    const el = scrollRef.current

    if (!el) {
      return
    }

    let raf = 0

    const read = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        setViewport(current => {
          const next = { scrollTop: el.scrollTop, height: el.clientHeight }

          return next.scrollTop === current.scrollTop && next.height === current.height ? current : next
        })
      })
    }

    read()
    el.addEventListener('scroll', read, { passive: true })
    const observer = new ResizeObserver(read)
    observer.observe(el)

    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('scroll', read)
      observer.disconnect()
    }
  }, [scrollRef])

  // Measure the mounted rows (data-row-key from TurnRow) after every commit. A
  // zero-height rect (jsdom, hidden pane) is ignored, so nothing is ever cached
  // from an unlaid-out environment.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: measures after every commit; setState is guarded by 'changed' and converges
  useLayoutEffect(() => {
    if (!V1_VIEWPORT_WINDOW) {
      return
    }

    const el = scrollRef.current

    if (!el) {
      return
    }

    let changed = false

    el.querySelectorAll<HTMLElement>('[data-row-key]').forEach(node => {
      const key = node.dataset.rowKey
      const height = node.getBoundingClientRect().height

      if (key && height > 0 && cache.heights.get(key) !== Math.round(height)) {
        cache.heights.set(key, height)
        changed = true
      }
    })

    if (changed) {
      setMeasureTick(tick => tick + 1)
    }
  })

  // Unlaid-out viewport (clientHeight 0, e.g. jsdom or a hidden pane), flag off,
  // or no measured height yet: mount exactly what list.tsx asked for, unchanged.
  if (!V1_VIEWPORT_WINDOW || viewport.height <= 0 || rows.length === 0 || cache.heights.size === 0) {
    return <>{rows}</>
  }

  const keys = rows.map(rowKeyOf)
  const split = splitTranscriptWindow({
    rowKeys: keys,
    heights: cache.heights,
    scrollTop: viewport.scrollTop,
    viewportHeight: viewport.height
  })

  if (split.start === 0 && split.end === keys.length) {
    return <>{rows}</>
  }

  return (
    <>
      {split.start > 0 && <TranscriptPlaceholderRow heightPx={split.headHeightPx} rowKey={`head:${split.start}`} />}
      {rows.slice(split.start, split.end)}
      {split.end < keys.length && (
        <TranscriptPlaceholderRow heightPx={split.tailHeightPx} rowKey={`tail:${split.end}`} />
      )}
    </>
  )
})
