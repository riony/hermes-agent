import { describe, expect, it } from 'vitest'

import { toChatMessages } from './hydration'

// An image attached earlier in the session, as a transcript API hands the stored user row to a
// client whose gateway did not project it (#172311, #156997): the durable text keeps only the
// model-facing hint `[Image attached at: <path>]`, followed by one `[screenshot]` per flattened
// image part. A phone-sent image carries no caption, so the hint is the whole prompt.
const IMAGE = '/home/me/.hermes/cache/documents/native-inputs/abc/upload_x.png'

const hydrated = (content: string) => {
  const [message] = toChatMessages([{ content, role: 'user', timestamp: 100 }] as never)

  return { message, text: message.parts.map(part => ('text' in part ? part.text : '')).join('') }
}

describe('toChatMessages with an image attached earlier in the session', () => {
  it('shows a caption-less marker row as the image alone, never as the path (#172311)', () => {
    const { message, text } = hydrated(`[Image attached at: ${IMAGE}]\n[screenshot]`)

    expect(message.attachmentRefs).toEqual([`@image:${IMAGE}`])
    expect(text).toBe('')
  })

  it('shows a marker row without placeholders as the image alone', () => {
    const { message, text } = hydrated(`[Image attached at: ${IMAGE}]`)

    expect(message.attachmentRefs).toEqual([`@image:${IMAGE}`])
    expect(text).toBe('')
  })

  it('keeps the caption and lifts the image from a captioned marker row', () => {
    const { message, text } = hydrated(`Look at this\n\n[Image attached at: ${IMAGE}]\n[screenshot]`)

    expect(message.attachmentRefs).toEqual([`@image:${IMAGE}`])
    expect(text).toBe('Look at this')
  })

  it('keeps a caption followed by a bare hint line as text, with no attachment refs', () => {
    // The client cannot check a placeholder-less path against the disk, so only a whole-prompt
    // block is lifted (above); after a caption the line stays prose, as the transcript contract
    // test in chat-messages.test.ts requires.
    const stored = `Look at this\n\n[Image attached at: ${IMAGE}]`
    const { message, text } = hydrated(stored)

    expect(message.attachmentRefs).toBeUndefined()
    expect(text).toBe(stored)
  })
})
