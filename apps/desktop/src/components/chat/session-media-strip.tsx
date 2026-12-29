import { useState } from 'react'

import { DirectiveImage } from '@/components/assistant-ui/directive-content'
import { useMediaPlaybackSrc } from '@/hooks/use-media-playback-src'
import { LIGHTBOX_GALLERY_ATTR } from '@/lib/lightbox-gallery'
import { mediaName } from '@/lib/media'
import type { SessionMediaItem } from '@/lib/session-media'

import { TranscriptVideo } from './transcript-video'

/**
 * The session's images and videos as one thumbnail strip, in transcript order.
 *
 * Images reuse the directive thumbnail (bounded inline paint, full resolution in the
 * lightbox) inside a lightbox gallery container, so a click opens the transcript lightbox
 * and next/previous step through the strip. A video tile is a click target: it swaps in the
 * transcript player fed by the same stream-ticket source the transcript uses, so it inherits
 * the click-to-load handler (#171936) and the ticket re-resolution.
 */
export function SessionMediaStrip({ items }: { items: readonly SessionMediaItem[] }) {
  const [playing, setPlaying] = useState<string | null>(null)

  if (items.length === 0) {
    return null
  }

  return (
    <div
      className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-(--ui-stroke-tertiary) px-3 py-1.5"
      data-slot="aui_session-media-strip"
      {...{ [LIGHTBOX_GALLERY_ATTR]: '' }}
    >
      {items.map(item =>
        item.kind === 'image' ? (
          <DirectiveImage
            className="size-12 rounded-md border border-(--ui-stroke-tertiary) object-cover"
            id={item.ref}
            key={`${item.kind}:${item.path}`}
            label={mediaName(item.path)}
          />
        ) : item.path === playing ? (
          <InlineVideo key={`${item.kind}:${item.path}`} path={item.path} />
        ) : (
          <button
            aria-label={`Play ${mediaName(item.path)}`}
            className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-md border border-(--ui-stroke-tertiary) bg-muted text-sm text-muted-foreground hover:text-foreground"
            data-slot="aui_session-media-video"
            key={`${item.kind}:${item.path}`}
            onClick={() => setPlaying(item.path)}
            title={mediaName(item.path)}
            type="button"
          >
            <span aria-hidden>▶</span>
            <span className="sr-only">video</span>
          </button>
        )
      )}
    </div>
  )
}

/** The inline player for one video tile; the ticket is requested only once the user asks to play. */
function InlineVideo({ path }: { path: string }) {
  const { failed, onError, onLoadedMetadata, src } = useMediaPlaybackSrc(path)

  if (!src || failed) {
    return null
  }

  return (
    <TranscriptVideo
      className="h-12 w-24 shrink-0 rounded-md bg-black"
      controls
      onError={onError}
      onLoadedMetadata={onLoadedMetadata}
      src={src}
    />
  )
}
