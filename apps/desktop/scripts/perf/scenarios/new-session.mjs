// New-session latency. Backend tier. Measures the real new-session path:
// clicking "New chat" → the renderer's session.create round trip → the
// fresh draft + composer painted. Report-only, measurement-only (ui-perf
// mission). Fails loudly on a missing button, a timeout, or empty samples —
// a 0 ms number here would mean the surface never painted (upstream #168100
// false-pass class), so it is an error, not a result.
//
//   node scripts/perf/run.mjs new-session --spawn --prod [--rounds 5]

import { SELECTORS, sleep } from '../lib/cdp.mjs'
import { summarize } from '../lib/stats.mjs'

export default {
  name: 'new-session',
  tier: 'backend',
  description: 'New-chat click → fresh draft + composer painted (backend path).',
  requiredOpts: [],
  async run(cdp, opts = {}) {
    const rounds = Number(opts.rounds ?? 5)
    await cdp.send('Runtime.enable')

    const samples = []
    for (let i = 0; i < rounds; i++) {
      const s = await cdp.eval(`(async () => {
        if (!window.__PERF_DRIVE__) return { error: 'perf driver missing' }
        const before = window.__PERF_DRIVE__.freshDraftKey()
        const button = [...document.querySelectorAll('button[aria-label]')]
          .find(el => /^(new chat|new session|new session tab|new chat tab)$/i.test((el.getAttribute('aria-label') || '').trim()))
        if (!button) {
          return {
            error: 'new-chat button missing',
            labels: [...document.querySelectorAll('button[aria-label]')].map(el => el.getAttribute('aria-label')).slice(0, 30)
          }
        }
        const t0 = performance.now()
        button.click()
        const deadline = performance.now() + 10000
        while (performance.now() < deadline) {
          await new Promise(resolve => requestAnimationFrame(resolve))
          const rotated = window.__PERF_DRIVE__.freshDraftKey() !== before
          const composer = document.querySelector(${JSON.stringify(SELECTORS.composer)})
          const painted = rotated && composer && document.querySelectorAll(${JSON.stringify(SELECTORS.assistantMessage)}).length === 0
          if (painted) return { ms: performance.now() - t0, route: location.hash }
        }
        return { error: 'timeout waiting for the fresh draft + composer' }
      })()`)
      if (s.error) {
        throw new Error(`new-session: ${s.error}${s.labels ? ` (buttons seen: ${JSON.stringify(s.labels)})` : ''}`)
      }
      samples.push(s.ms)
      await sleep(400)
    }

    if (!samples.length) {
      throw new Error('new-session: no samples collected — refusing to report 0 ms')
    }

    const sum = summarize(samples)
    return {
      metrics: { new_session_p95_ms: sum.p95, new_session_p50_ms: sum.p50 },
      detail: { rounds, samples: sum }
    }
  }
}
