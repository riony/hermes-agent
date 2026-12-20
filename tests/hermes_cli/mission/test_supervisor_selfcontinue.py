"""Self-continue (evaluator cadence) supervisor tests, split from
test_supervisor.py to respect the FILE_LINES budget."""

import pytest

from tests.hermes_cli.mission.test_supervisor import (
    FakeRunner,
    _mission,
    make_supervisor,
)


@pytest.mark.platforms("posix")
def test_self_continue_defers_to_cadence_and_resets(tmp_path):
    """eval_cadence=3: after the first boundary (which always evaluates once
    to record the INBOX baseline), two clean cycles defer via synthetic
    self-continue directives, and the third boundary evaluates and resets
    the count."""
    store = _mission(tmp_path, "sc1")
    state = store.load_state()
    state["eval_cadence"] = 3
    store.save_state(state)
    runner = FakeRunner(
        store,
        executor_steps=[{"rc": 0, "session": "local-a"}] * 4,
        evaluator_steps=[
            {"directive": "CONTINUE"},  # bootstrap
            {"directive": "CONTINUE"},  # cycle 1: baseline boundary
            {"directive": "GOAL_MET"},  # cycle 4: cadence boundary
        ],
    )
    sup = make_supervisor(store, runner)
    rc = sup.run()
    assert rc == 0
    assert store.has_flag("SLEEP")
    # evaluations ran exactly three times (bootstrap, cycle 1, cycle 4)
    eval_prompts = sorted(p.name for p in store.run.glob("eval_prompt_d*.md"))
    assert len(eval_prompts) == 3
    # cycles 2 and 3 deferred via synthetic directives
    synthetic = sorted(store.directives.glob("*self-continue*"))
    assert len(synthetic) == 2
    for path in synthetic:
        assert "verdict: CONTINUE" in path.read_text(encoding="utf-8")
    state = store.load_state()
    assert state["cycles_since_eval"] == 0  # reset at the boundary
    assert "self-continue" in store.log.read_text(encoding="utf-8")
    # the go prompt for a deferred cycle explains the cadence
    assert "operator cadence" in (store.run / "go_prompt_cycle2.md").read_text(
        encoding="utf-8"
    )


@pytest.mark.platforms("posix")
def test_self_continue_inbox_entry_forces_evaluation(tmp_path):
    """An operator INBOX entry between boundaries forces a full evaluation
    even mid-cadence — steering is never left waiting behind a deferral."""
    store = _mission(tmp_path, "sc2")
    state = store.load_state()
    state["eval_cadence"] = 5
    store.save_state(state)
    runner = FakeRunner(
        store,
        executor_steps=[{"rc": 0, "session": "local-a"}] * 2,
        evaluator_steps=[
            {"directive": "CONTINUE"},  # cycle 1: baseline boundary
            {"directive": "GOAL_MET"},  # cycle 2: INBOX-forced evaluation
        ],
    )
    sup = make_supervisor(store, runner)
    # cycle 1 manually (no bootstrap: a direct iteration skips it), then an
    # operator INBOX entry lands before the next boundary
    assert sup._run_one_iteration() is False  # cycle 1: evaluates (baseline)
    (store.root / "INBOX.md").write_text(
        (store.root / "INBOX.md").read_text(encoding="utf-8")
        + "\n- [now] human: mid-mission steering entry\n",
        encoding="utf-8",
    )
    rc = sup.run()
    assert rc == 0
    # cycle 2 must have evaluated (the INBOX entry), not deferred
    assert len(list(store.run.glob("eval_prompt_d*.md"))) == 2
    assert not list(store.directives.glob("*self-continue*"))


@pytest.mark.platforms("posix")
def test_self_continue_crash_forces_evaluation(tmp_path):
    """A crashed cycle evaluates immediately even mid-cadence."""
    store = _mission(tmp_path, "sc3")
    state = store.load_state()
    state["eval_cadence"] = 5
    store.save_state(state)
    runner = FakeRunner(
        store,
        executor_steps=[
            {"rc": 0, "session": "local-a"},  # cycle 1: baseline evaluation
            {"rc": 3},  # cycle 2: crash -> must evaluate
        ],
        evaluator_steps=[
            {"directive": "CONTINUE"},  # bootstrap
            {"directive": "CONTINUE"},  # cycle 1
            {"directive": "GOAL_MET"},  # cycle 2: crash review
        ],
    )
    sup = make_supervisor(store, runner)
    rc = sup.run()
    assert rc == 0
    # the crash cycle was evaluated (crash-review logged), never deferred
    assert "crash-review" in store.log.read_text(encoding="utf-8")
    assert not list(store.directives.glob("*self-continue*"))


@pytest.mark.platforms("posix")
def test_usage_deltas_accumulate_per_role(tmp_path):
    """Settlement usage (session-cumulative) books per-cycle deltas; a fresh
    session's full figure counts once; missing usage is skipped."""
    store = _mission(tmp_path, "us1")
    runner = FakeRunner(
        store,
        executor_steps=[
            {"rc": 0, "session": "local-a"},
            {"rc": 0, "session": "local-a"},
        ],
        evaluator_steps=[
            {"directive": "CONTINUE"},
            {"directive": "CONTINUE"},
            {"directive": "GOAL_MET"},
        ],
    )
    sup = make_supervisor(store, runner)
    # usage rides the per-step settlement records (session-cumulative):
    # executor cycle 1: 10k in / 2k out; cycle 2: 15k / 3k (same session,
    # monotonic); the evaluator invocations are FRESH sessions whose
    # cumulative starts below the executor's last figure — full figure once.
    runner.executor_steps[0]["usage"] = {
        "input_tokens": 10_000,
        "output_tokens": 2_000,
        "total_tokens": 12_000,
    }
    runner.executor_steps[1]["usage"] = {
        "input_tokens": 15_000,
        "output_tokens": 3_000,
        "total_tokens": 18_000,
    }
    runner.evaluator_steps[0]["usage"] = {
        "input_tokens": 6_000,
        "output_tokens": 900,
        "total_tokens": 6_900,
    }
    runner.evaluator_steps[1]["usage"] = {
        "input_tokens": 6_100,
        "output_tokens": 950,
        "total_tokens": 7_050,
    }
    rc = sup.run()
    assert rc == 0
    state = store.load_state()
    ex = state["usage_totals"]["executor"]
    assert ex["cycles"] == 2
    assert ex["total_tokens"] == 18_000  # 12k + (18k - 12k)
    assert ex["input_tokens"] == 15_000
    ev = state["usage_totals"]["evaluator"]
    assert (
        ev["cycles"] == 2
    )  # bootstrap + cycle-1 evaluated; later one is same-session delta
    assert ev["total_tokens"] == 7_050  # 6_900 + (7_050 - 6_900)
