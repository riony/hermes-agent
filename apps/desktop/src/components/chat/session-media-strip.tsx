import { useState } from 'react'

import { DirectiveImage } from '@/components/assistant-ui/directive-content'
import { Tip } from '@/components/ui/tooltip'
import { useMediaPlaybackSrc } from '@/hooks/use-media-playback-src'
import { LIGHTBOX_GALLERY_ATTR } from '@/lib/lightbox-gallery'
import { mediaName } from '@/lib/media'
import type { SessionMediaItem } from '@/lib/session-media'

import { OpenMediaFailedNote, useOpenMediaFile } from './media-attachment'
import { TranscriptVideo } from './transcript-video'

/**
 * The session's images and videos as one thumbnail strip, in transcript order.
 *
 * Images reuse the directive thumbnail (bounded inline paint, full resolution in the
 * lightbox) inside a lightbox gallery container, so a click opens the transcript lightbox
 * and next/previous step through the strip. A video tile is a click target: it swaps in the
 * transcript player fed by the same stream-ticket source the transcript uses, so it inherits
 * the click-to-load handler (#171936) and the ticket re-resolution. The tile keeps its place
 * in every state (see VideoTile); a close control returns it to the thumbnail.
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
          <VideoTile item={item} key={`${item.kind}:${item.path}`} onClose={() => setPlaying(null)} />
        ) : (
          <VideoThumbnail
            key={`${item.kind}:${item.path}`}
            name={mediaName(item.path)}
            onPlay={() => setPlaying(item.path)}
          />
        )
      )}
    </div>
  )
}

function VideoThumbnail({ name, onPlay }: { name: string; onPlay: () => void }) {
  return (
    <Tip label={name}>
      <button
        aria-label={`Play ${name}`}
        className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-md border border-(--ui-stroke-tertiary) bg-muted text-sm text-muted-foreground hover:text-foreground"
        data-slot="aui_session-media-video"
        onClick={onPlay}
        type="button"
      >
        <span aria-hidden>▶</span>
        <span className="sr-only">video</span>
      </button>
    </Tip>
  )
}

/**
 * A video tile after its click, in the transcript's own player path. The ticket is requested
 * only now, and the tile keeps its place while that takes a gateway round-trip (loading) and
 * after it fails (the open-file fallback the transcript player offers), instead of vanishing.
 * The player is tall enough to show a picture above the native control bar (the transcript
 * player's own max-h-112 is the precedent); Close returns to the thumbnail.
 */
function VideoTile({ item, onClose }: { item: SessionMediaItem; onClose: () => void }) {
  const { failed, onError, onLoadedMetadata, src } = useMediaPlaybackSrc(item.path)
  const name = mediaName(item.path)
  const { open, openFailed } = useOpenMediaFile(item.path)

  if (failed) {
    return (
      <span
        className="flex h-12 shrink-0 items-center gap-2 rounded-md border border-(--ui-stroke-tertiary) bg-muted px-2 text-xs text-muted-foreground"
        data-slot="aui_session-media-video"
      >
        <button className="ref text-xs font-medium hover:text-foreground" onClick={open} type="button">
          Open {name}
        </button>
        {openFailed && <OpenMediaFailedNote name={name} />}
      </span>
    )
  }

  if (!src) {
    return (
      <button
        aria-busy="true"
        aria-label={`Loading ${name}`}
        className="grid size-12 shrink-0 place-items-center rounded-md border border-(--ui-stroke-tertiary) bg-muted text-sm text-muted-foreground"
        data-slot="aui_session-media-video"
        disabled
        type="button"
      >
        <span aria-hidden>▶</span>
        <span className="sr-only">Loading video</span>
      </button>
    )
  }

  return (
    <span className="flex shrink-0 items-start gap-1" data-slot="aui_session-media-video">
      <TranscriptVideo
        className="h-40 w-72 max-w-full rounded-md bg-black"
        controls
        onError={onError}
        onLoadedMetadata={onLoadedMetadata}
        src={src}
      />
      <button
        aria-label="Close video"
        className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={onClose}
        type="button"
      >
        <span aria-hidden>×</span>
      </button>
    </span>
  )
}
