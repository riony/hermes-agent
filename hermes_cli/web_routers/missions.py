"""Missions view routes: read-only registry + operator INBOX/escalation actions.

Backed by :mod:`hermes_cli.mission_registry` over the mission protocol files
under the missions root (``HERMES_MISSIONS_ROOT`` or ``~/plans``). GETs never
write; the two POSTs append to INBOX.md and (approve) release run/PAUSE with
the same token-checked resume transition as ``hermes mission resume``.
"""

from __future__ import annotations

import asyncio
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from hermes_cli import mission_registry as registry
from hermes_cli.web_routers._common import config_scoped_to_thread

router = APIRouter()


class InboxBody(BaseModel):
    text: str


class EscalationBody(BaseModel):
    decision: str
    text: Optional[str] = None


class ResumeBody(BaseModel):
    token: str


class StartBody(BaseModel):
    spine: Optional[str] = None


@router.get("/api/missions")
async def get_missions():
    """List mission rows (name, state, cycle, last verdict, age, flags, sessions)."""

    def _run():
        return {"missions": registry.list_missions()}

    return await asyncio.to_thread(_run)


@router.get("/api/missions/{mission_id}")
async def get_mission(mission_id: str):
    """Detail for one mission: goal, state, timeline, supervisor log tail, INBOX, escalation."""

    def _run():
        try:
            return registry.mission_detail(mission_id)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    return await asyncio.to_thread(_run)


@router.get("/api/missions/{mission_id}/sessions")
async def get_mission_sessions(mission_id: str):
    """Mission-scoped sessions (executor + evaluator ids from state.json), read-only."""

    def _run():
        try:
            return registry.mission_sessions(mission_id)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    return await asyncio.to_thread(_run)


@router.get("/api/missions/{mission_id}/sessions/{session_id}/messages")
async def get_mission_session_messages(mission_id: str, session_id: str):
    """Read-only transcript of one mission session."""

    def _run():
        try:
            return registry.mission_session_messages(mission_id, session_id)
        except (registry.MissionNotFound, registry.MissionSessionNotFound) as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    return await asyncio.to_thread(_run)


@router.post("/api/missions/{mission_id}/inbox")
async def post_mission_inbox(mission_id: str, body: InboxBody):
    """Append a human INBOX entry (same format as ``hermes mission inbox``)."""

    def _run():
        try:
            entry = registry.append_inbox_by_id(mission_id, body.text)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"ok": True, "entry": entry}

    return await asyncio.to_thread(_run)


@router.post("/api/missions/{mission_id}/escalation")
async def post_mission_escalation(mission_id: str, body: EscalationBody):
    """Approve (append answer + release PAUSE) or deny (append denial, keep PAUSE)."""

    def _run():
        try:
            result = registry.resolve_escalation_by_id(mission_id, body.decision, body.text)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"ok": True, **result}

    return await asyncio.to_thread(_run)


@router.post("/api/missions/{mission_id}/pause")
async def post_mission_pause(mission_id: str, profile: Optional[str] = None):
    """Set PAUSE (fresh token) — a running cycle finishes, then the supervisor parks."""

    def _run():
        try:
            result = registry.pause_mission_by_id(mission_id)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"ok": True, **result}

    return await config_scoped_to_thread(profile, _run)


@router.post("/api/missions/{mission_id}/resume")
async def post_mission_resume(mission_id: str, body: ResumeBody, profile: Optional[str] = None):
    """Token-checked release of PAUSE: the token observed on the detail GET must be presented."""

    def _run():
        try:
            result = registry.resume_mission_by_id(mission_id, body.token)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"ok": True, **result}

    return await config_scoped_to_thread(profile, _run)


@router.post("/api/missions/{mission_id}/sleep")
async def post_mission_sleep(mission_id: str, profile: Optional[str] = None):
    """Set SLEEP — the supervisor exits cleanly at the next cycle boundary."""

    def _run():
        try:
            result = registry.sleep_mission_by_id(mission_id)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"ok": True, **result}

    return await config_scoped_to_thread(profile, _run)


@router.post("/api/missions/{mission_id}/wake")
async def post_mission_wake(mission_id: str, profile: Optional[str] = None):
    """Clear SLEEP and restart the recorded spine."""

    def _run():
        try:
            result = registry.wake_mission_by_id(mission_id)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except registry.MissionControlUnavailable as exc:
            raise HTTPException(status_code=503, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"ok": True, **result}

    return await config_scoped_to_thread(profile, _run)


@router.post("/api/missions/{mission_id}/start")
async def post_mission_start(mission_id: str, body: StartBody, profile: Optional[str] = None):
    """Start a stopped mission: refuses an unfilled goal or a live spine."""

    def _run():
        try:
            result = registry.start_mission_by_id(mission_id, body.spine)
        except registry.MissionNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except registry.MissionControlUnavailable as exc:
            raise HTTPException(status_code=503, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        return {"ok": True, **result}

    return await config_scoped_to_thread(profile, _run)
