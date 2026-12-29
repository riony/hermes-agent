import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { atom } from 'nanostores'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { type SessionView, SessionViewProvider } from '@/app/chat/session-view'
import { I18nProvider } from '@/i18n/context'
import type { ChatMessage } from '@/lib/chat-messages'
import { assistantTextPart } from '@/lib/chat-messages/parts'
import { LIGHTBOX_GALLERY_ATTR, LIGHTBOX_SRC_ATTR } from '@/lib/lightbox-gallery'
import { collectSessionMedia, type SessionMediaItem } from '@/lib/session-media'
import { $transcriptLightbox, resetTranscriptLightbox } from '@/store/transcript-lightbox'

import { SessionMediaStrip } from './session-media-strip'

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const STREAM = (path: string) => `hermes-media://stream/${encodeURIComponent(path)}`

// The player's source hook is the transcript's own stream-ticket resolver; the strip only
// hands its result to TranscriptVideo, so the hook is mocked. The state is mutable per test:
// a real ticket resolves after a gateway round-trip (src '' until then) or fails outright.
const playbackState = vi.hoisted(() => ({ failed: false, resolved: true }))

vi.mock('@/hooks/use-media-playback-src', () => ({
  useMediaPlaybackSrc: (path: string) => {
    const base = { kind: 'video', onError: vi.fn(), onLoadedMetadata: vi.fn() }

    // Resolving: the ticket has not come back yet. Failed: it never will. Otherwise: resolved.
    if (!playbackState.resolved) {
      return { ...base, failed: false, src: '' }
    }

    if (playbackState.failed) {
      return { ...base, failed: true, src: '' }
    }

    return { ...base, failed: false, src: STREAM(path) }
  }
}))

// The directive thumbnail downscales inline; the test paints the bridge's bytes untouched.
vi.mock('@/lib/image-resize', () => ({
  downscaleDataUrlForPreview: async () => null,
  FALLBACK_PLACEHOLDER: 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
}))

const IMAGE_A: SessionMediaItem = { kind: 'image', path: '/home/me/shots/a.png', ref: '@image:/home/me/shots/a.png' }
const VIDEO_B: SessionMediaItem = { kind: 'video', path: '/home/me/clips/b.mp4', ref: '@file:/home/me/clips/b.mp4' }
const IMAGE_C: SessionMediaItem = { kind: 'image', path: '/home/me/shots/c.png', ref: '@image:/home/me/shots/c.png' }

function renderStrip(items: readonly SessionMediaItem[]) {
  // The directive loader resolves a session-relative path against the view's cwd; the open-file
  // fallback reads the view's session ids.
  const view = {
    $cwd: atom('/home/me/sessions/s1'),
    $runtimeId: atom<string | null>(null),
    $storedId: atom<string | null>(null)
  } as unknown as SessionView

  return render(
    <I18nProvider configClient={{ getConfig: async () => ({}), saveConfig: async () => ({ ok: true }) }}>
      <SessionViewProvider value={view}>
        <SessionMediaStrip items={items} />
      </SessionViewProvider>
    </I18nProvider>
  )
}

function tiles(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[data-slot="aui_directive-image"], [data-slot="aui_session-media-video"]')].map(
    el => el.getAttribute('aria-label') ?? el.querySelector('img')?.alt ?? ''
  )
}

describe('SessionMediaStrip', () => {
  beforeEach(() => {
    playbackState.failed = false
    playbackState.resolved = true
  })

  afterEach(() => {
    cleanup()
    resetTranscriptLightbox()
    vi.unstubAllGlobals()
  })

  it('shows one thumbnail per item in transcript order, inside one lightbox gallery', async () => {
    vi.stubGlobal('hermesDesktop', { readFileDataUrl: vi.fn(async () => PNG) })
    const { container } = renderStrip([IMAGE_A, VIDEO_B, IMAGE_C])

    await waitFor(() => expect(tiles(container)).toEqual(['a.png', 'Play b.mp4', 'c.png']))

    const strip = container.querySelector('[data-slot="aui_session-media-strip"]')

    expect(strip?.hasAttribute(LIGHTBOX_GALLERY_ATTR)).toBe(true)
    expect([...container.querySelectorAll(`[${LIGHTBOX_SRC_ATTR}]`)]).toHaveLength(2)
  })

  it('opens the transcript lightbox for an image thumbnail click (lightbox)', async () => {
    vi.stubGlobal('hermesDesktop', { readFileDataUrl: vi.fn(async () => PNG) })
    const { container } = renderStrip([IMAGE_A, VIDEO_B])

    await waitFor(() => expect(tiles(container)).toEqual(['a.png', 'Play b.mp4']))

    fireEvent.click(container.querySelector('[data-slot="aui_directive-image"] button')!)

    expect($transcriptLightbox.get()).toBe(PNG)
  })

  it('plays a video inline through the transcript player (video)', async () => {
    const { container } = renderStrip([VIDEO_B])

    fireEvent.click(container.querySelector('[data-slot="aui_session-media-video"]')!)

    await waitFor(() => expect(container.querySelector('video[controls]')).not.toBeNull())
    expect(container.querySelector('video')?.getAttribute('src')).toBe(STREAM(VIDEO_B.path))
  })

  it('renders nothing for a session without media', () => {
    const { container } = renderStrip([])

    expect(container.innerHTML).toBe('')
  })

  it('keeps the video tile rendered while the stream ticket resolves', () => {
    playbackState.resolved = false
    const { container } = renderStrip([VIDEO_B])

    fireEvent.click(container.querySelector('[data-slot="aui_session-media-video"]')!)

    const tile = container.querySelector('[data-slot="aui_session-media-video"]')

    expect(tile).not.toBeNull()
    expect(tile?.getAttribute('aria-busy') === 'true' || (tile as HTMLButtonElement | null)?.disabled === true).toBe(true)
    expect(container.querySelector('video')).toBeNull()
  })

  it('keeps the video tile rendered with an open-file fallback when the ticket fails', () => {
    playbackState.failed = true
    const { container } = renderStrip([VIDEO_B])

    fireEvent.click(container.querySelector('[data-slot="aui_session-media-video"]')!)

    expect(container.querySelector('[data-slot="aui_session-media-video"]')).not.toBeNull()
    expect(screen.getByText(/^Open /)).toBeTruthy()
    expect(container.querySelector('video')).toBeNull()
  })

  it('returns from the inline player to the thumbnail through a close control', async () => {
    const { container } = renderStrip([VIDEO_B])

    fireEvent.click(container.querySelector('[data-slot="aui_session-media-video"]')!)

    await waitFor(() => expect(container.querySelector('video[controls]')).not.toBeNull())
    fireEvent.click(screen.getByLabelText(/^Close/))

    expect(container.querySelector('video')).toBeNull()
    expect(container.querySelector('[data-slot="aui_session-media-video"]')?.getAttribute('aria-label')).toBe('Play b.mp4')
  })

  it('collects user attachments and agent MEDIA tags in transcript order', () => {
    const messages = [
      { id: 'u1', role: 'user', attachmentRefs: ['@image:/home/me/shots/a.png'], parts: [] },
      { id: 'a1', role: 'assistant', parts: [assistantTextPart('Here you go: MEDIA:/home/me/clips/b.mp4')] },
      { id: 'u2', role: 'user', attachmentRefs: ['@image:/home/me/shots/a.png', '@file:/home/me/notes.txt'], parts: [] },
      { id: 'a2', role: 'assistant', parts: [assistantTextPart('MEDIA:/home/me/shots/c.png')] }
    ] as unknown as ChatMessage[]

    expect(collectSessionMedia(messages)).toEqual([IMAGE_A, VIDEO_B, IMAGE_C])
  })
})
