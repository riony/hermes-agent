# Regression tests appended for the crash-rotation and layout-gate features.
# Appended to tests/hermes_cli/mission/test_supervisor.py and test_cli.py.
import shutil

import pytest


def test_crash_rotates_executor_session(tmp_path):
    """A crash cycle rotates the executor session: the capped/suspect session
    is never resumed; the next cycle bootstraps a fresh one and the rotated
    id is recorded for goal-met archiving."""
    from tests.hermes_cli.mission.test_supervisor import (
        FakeRunner,
        _mission,
        make_supervisor,
    )

    store = _mission(tmp_path, "rot")
    runner = FakeRunner(
        store,
        executor_steps=[
            {"rc": 0, "session": "local-a"},
            {"rc": 3},
            {"rc": 0, "session": "local-b"},
        ],
        evaluator_steps=[
            {"directive": "CONTINUE"},  # bootstrap
            {"directive": "CONTINUE"},  # cycle 1 (clean)
            {"directive": "CONTINUE"},  # cycle 2 (crash review)
            {"directive": "GOAL_MET"},  # cycle 3 (fresh session)
        ],
    )
    sup = make_supervisor(store, runner)
    assert sup.run() == 0
    state = store.load_state()
    assert state.get("rotated_executor_sessions") == ["local-a"]
    assert state["executor_session"] == "local-b", (
        f"state={state} "
        f"log-tail={store.log.read_text(encoding='utf-8')[-900:]}"
    )
    log_text = store.log.read_text(encoding="utf-8")
    assert "session rotated" in log_text
    assert "crash-review" in log_text


def test_clean_cycles_never_rotate(tmp_path):
    """Rotation is crash-only: clean cycles keep their session."""
    from tests.hermes_cli.mission.test_supervisor import (
        FakeRunner,
        _mission,
        make_supervisor,
    )

    store = _mission(tmp_path, "norot")
    runner = FakeRunner(
        store,
        executor_steps=[
            {"rc": 0, "session": "local-a"},
            {"rc": 0},
        ],
        evaluator_steps=[
            {"directive": "CONTINUE"},  # bootstrap
            {"directive": "CONTINUE"},  # cycle 1
            {"directive": "GOAL_MET"},  # cycle 2
        ],
    )
    sup = make_supervisor(store, runner)
    assert sup.run() == 0
    state = store.load_state()
    assert state["executor_session"] == "local-a"
    assert not state.get("rotated_executor_sessions")


def test_start_refuses_missing_layout_dirs(tmp_path):
    """A hand-assembled mission dir without directives/ is refused at start
    with a fix-it message, instead of crashing at promotion time later."""
    from tests.hermes_cli.mission.test_cli import _fill_goal, _mission_dir, run_cli

    run_cli(["init", "cli-layout", "--root", str(tmp_path)])
    mission = _mission_dir(tmp_path, "cli-layout")
    _fill_goal(mission)
    shutil.rmtree(mission / "directives")
    with pytest.raises(SystemExit, match="missing directives"):
        run_cli(["start", str(mission), "--spine", "daemon"])
