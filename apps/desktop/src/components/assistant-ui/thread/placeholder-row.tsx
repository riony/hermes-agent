/**
 * C13 prototype (phase 2) — V1 viewport-window transcript, chunk 1.
 *
 * PROTOTYPE MARKER: branch phase2/v1-viewport-transcript. Pure addition, not wired
 * into list.tsx yet; no test files on this branch.
 *
 * Height-preserving stand-in for a turn outside the viewport window: it keeps the
 * list's scrollHeight (and therefore the scroll-anchor math in list.tsx and
 * planThreadScrollRestore) intact while the turn itself is not mounted.
 */

import { memo } from 'react'

export interface TranscriptPlaceholderRowProps {
  /** Row key from the row-keys ledger (the same key TurnRow uses). */
  rowKey: string
  /** Reserved height in CSS pixels; comes from TranscriptRowHeights.heightOrFallback. */
  heightPx: number
}

export const TranscriptPlaceholderRow = memo(function TranscriptPlaceholderRow({
  rowKey,
  heightPx
}: TranscriptPlaceholderRowProps) {
  return (
    <div
      aria-hidden="true"
      data-transcript-placeholder={rowKey}
      className="w-full shrink-0 [contain:strict]"
      style={{ height: `${heightPx}px` }}
    />
  )
})
