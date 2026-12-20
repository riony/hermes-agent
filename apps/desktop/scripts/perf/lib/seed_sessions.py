#!/usr/bin/env python
"""Seed deterministic perf sessions into an isolated HERMES_HOME.

ui-perf mission, harness-only. Writes two stored desktop sessions through
the repository's own persistence API — the same write path the gateway
uses — so ``<home>/state.db`` holds exactly what a real desktop session
looks like:

  20261219_010203_a1b2c3  "Perf seed A (long)"   240 messages  marker PERFSEED-A
  20261219_010204_d4e5f6  "Perf seed B (short)"   24 messages  marker PERFSEED-B

Invoked by lib/launch.mjs (seedPerfSessions) with the backend's interpreter:

    HERMES_HOME=<home> PYTHONPATH=<repo> <python> seed_sessions.py <home>

No gateway, no LLM, no network. Message timestamps are fixed so relative
rendering is deterministic. Any error propagates — the harness refuses to
measure without the seeded sessions (upstream #168100 false-pass antidote).
"""

import os
import sys
from pathlib import Path

from persistence_assembly import open_persistence, profile_scope
from persistence.conversation.messages import NewMessage
from persistence.conversation.sessions import NewSession
from persistence.core.identity import SessionId

SEEDS = [
    ("20261219_010203_a1b2c3", "Perf seed A (long)", 120, "PERFSEED-A"),
    ("20261219_010204_d4e5f6", "Perf seed B (short)", 12, "PERFSEED-B"),
]

# Fixed epoch base — deterministic relative times for rendering order.
BASE_TIMESTAMP = 1_780_000_000.0


def seed(home: Path, sid: str, title: str, turns: int, marker: str) -> None:
    session_id = SessionId(sid)
    with open_persistence(profile_scope(home=home)) as p:
        p.sessions.create(
            NewSession(
                session_id=session_id,
                source="desktop",
                model="perf-seed",
                cwd=str(home),
                profile_name="default",
            )
        )
        p.sessions.set_title(session_id, title)
        messages = []
        t = BASE_TIMESTAMP
        for i in range(turns):
            messages.append(
                NewMessage(
                    role="user",
                    content=f"{marker} user turn {i}: " + "lorem ipsum " * 12,
                    timestamp=t,
                )
            )
            t += 1.0
            messages.append(
                NewMessage(
                    role="assistant",
                    content=f"{marker} assistant reply {i}: " + "dolor sit amet " * 24,
                    timestamp=t,
                )
            )
            t += 1.0
        p.messages.append_batch(session_id, messages, chunk_rows=500)


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: seed_sessions.py <hermes-home>", file=sys.stderr)
        return 2

    home = Path(sys.argv[1]).resolve()
    os.environ["HERMES_HOME"] = str(home)
    for sid, title, turns, marker in SEEDS:
        seed(home, sid, title, turns, marker)
        print(f"seeded {sid} ({title}): {turns * 2} messages")
    return 0


if __name__ == "__main__":
    sys.exit(main())
