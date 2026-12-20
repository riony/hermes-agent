/**
 * C13 prototype (phase 2) — V1 viewport-window transcript, chunk 3 (wiring).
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
 * Heights: TranscriptRowHeights keyed by the row-keys ledger key; unmeasured rows
 * use the 600 px fallback (the same value as TurnRow's contain-intrinsic-size
 * auto_37.5rem), so the placeholder DOM height equals the model height exactly.
 * Feeding real measured heights from TurnRow's ResizeObserver is chunk 5.
 *
 * No scrollTop writes here: the scroll listener is passive and only mirrors
 * scrollTop/clientHeight into local state to recompute the split.
 */

import { memo, useEffect, useState } from 'react'
import type { ReactElement, ReactNode, RefObject } from 'react'
import { TranscriptPlaceholderRow } from './placeholder-row'
import { createTranscriptRowHeights } from './row-height-cache'
import { splitTranscriptWindow } from './window-split'

/** PROTOTYPE MARKER: default OFF. Chunk 4 flips this to true (its own commit). */
export const V1_VIEWPORT_WINDOW = false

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

  // Unlaid-out viewport (clientHeight 0, e.g. jsdom or a hidden pane) or the flag
  // off: mount exactly what list.tsx asked for, unchanged.
  if (!V1_VIEWPORT_WINDOW || viewport.height <= 0 || rows.length === 0) {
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
      {split.start > 0 && <TranscriptPlaceholderRow rowKey={`head:${split.start}`} heightPx={split.headHeightPx} />}
      {rows.slice(split.start, split.end)}
      {split.end < keys.length && (
        <TranscriptPlaceholderRow rowKey={`tail:${split.end}`} heightPx={split.tailHeightPx} />
      )}
    </>
  )
})
