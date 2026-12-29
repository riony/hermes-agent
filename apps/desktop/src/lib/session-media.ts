import { formatRefValue } from '@/components/assistant-ui/directive-text'
import { unwrapReferenceValue } from '@/components/assistant-ui/reference-kinds'
import type { ChatMessage } from '@/lib/chat-messages'
import { mediaTagValues } from '@/lib/chat-messages/parts'
import { mediaKind } from '@/lib/media'

/** One image or video the session's transcript names, in transcript order. */
export interface SessionMediaItem {
  kind: 'image' | 'video'
  /** The unwrapped path: what the player and the kind classifier read. */
  path: string
  /** The `@image:` / `@file:` ref the directive thumbnail loader reads. */
  ref: string
}

const MEDIA_REF_RE = /^@(file|image):(.+)$/
const itemKey = (kind: SessionMediaItem['kind'], path: string): string => `${kind}:${path}`

// Per-message memo: the $messages atom is replaced on every streaming flush, but only the
// streaming message is a new object, so an unchanged message's items are read, not re-parsed.
const messageItems = new WeakMap<ChatMessage, SessionMediaItem[]>()

function messageMedia(message: ChatMessage): SessionMediaItem[] {
  const cached = messageItems.get(message)

  if (cached) {
    return cached
  }

  const items: SessionMediaItem[] = []
  const add = (kind: SessionMediaItem['kind'], path: string, ref: string) => {
    if (!items.some(item => itemKey(item.kind, item.path) === itemKey(kind, path))) {
      items.push({ kind, path, ref })
    }
  }
  const classify = (path: string): SessionMediaItem['kind'] | null => {
    const kind = mediaKind(path)

    return kind === 'image' || kind === 'video' ? kind : null
  }

  if (message.role === 'user') {
    // Composer refs (`@image:...`, `@file:clip.mp4`) in the order the user attached them.
    for (const raw of message.attachmentRefs ?? []) {
      const match = MEDIA_REF_RE.exec(raw.trim())

      if (!match) {
        continue
      }

      const path = unwrapReferenceValue(match[2])
      const kind = classify(path)

      if (kind) {
        add(kind, path, raw.trim())
      }
    }
  } else {
    // Agent `MEDIA:` tags: the raw text rides along as `mediaSource` once the tags are
    // rendered to links, so the values are read from the source, never re-parsed from a link.
    for (const part of message.parts) {
      if (part.type !== 'text') {
        continue
      }

      for (const value of mediaTagValues(part.mediaSource ?? part.text)) {
        const path = unwrapReferenceValue(value)
        const kind = classify(path)

        if (kind) {
          add(kind, path, `@${kind === 'image' ? 'image' : 'file'}:${formatRefValue(path)}`)
        }
      }
    }
  }

  messageItems.set(message, items)

  return items
}

/** The session's image and video items in transcript order; a repeated (kind, path) keeps its first position. */
export function collectSessionMedia(messages: readonly ChatMessage[]): SessionMediaItem[] {
  const items: SessionMediaItem[] = []

  for (const message of messages) {
    for (const item of messageMedia(message)) {
      if (!items.some(seen => itemKey(seen.kind, seen.path) === itemKey(item.kind, item.path))) {
        items.push(item)
      }
    }
  }

  return items
}
