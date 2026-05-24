import time
from typing import Optional, Tuple

from ..skill_registry.base_skill import CompositeSkillSpec, SkillResult
from ..skill_registry.skill_registry import SkillRegistry
from .condition_evaluator import extract_state, evaluate_condition


class CompositeExecutor:
    def __init__(self, env, skill_registry: SkillRegistry, programs: str = "old"):
        self.env = env
        self.registry = skill_registry
        self.programs = programs
        self._cached_programs: str = ""

    def _get_programs(self) -> str:
        if not self._cached_programs:
            self._cached_programs = self.registry.build_programs()
        return self._cached_programs

    def execute(self, spec: CompositeSkillSpec) -> SkillResult:
        initial_events = self.env.step("")
        state_before = extract_state(initial_events)
        trace = []
        last_events = initial_events

        max_iter = spec.loop["max_iterations"] if spec.loop else 1
        loop_condition = spec.loop["repeat_until"] if spec.loop else None

        for iteration in range(max_iter):
            result, last_events, trace = self._run_steps(spec, state_before, trace)

            if result == "aborted":
                state_after = extract_state(last_events)
                return SkillResult(
                    skill_name=spec.name,
                    status="failure",
                    reason="aborted to fallback",
                    state_before=state_before,
                    state_after=state_after,
                    failure_step=trace[-1] if trace else None,
                    trace=trace,
                )

            state_after = extract_state(last_events)

            if evaluate_condition(spec.interrupt_condition, state_after):
                trace.append("INTERRUPTED")
                fallback_result = self._run_fallback(spec, state_before, trace)
                if fallback_result:
                    return fallback_result
                return SkillResult(
                    skill_name=spec.name,
                    status="interrupted",
                    reason="interrupt condition met",
                    state_before=state_before,
                    state_after=state_after,
                    trace=trace,
                )

            if evaluate_condition(spec.failure_condition, state_after):
                trace.append("FAILURE_CONDITION_MET")
                return SkillResult(
                    skill_name=spec.name,
                    status="failure",
                    reason="failure condition met",
                    state_before=state_before,
                    state_after=state_after,
                    trace=trace,
                )

            if evaluate_condition(spec.success_condition, state_after):
                trace.append("SUCCESS")
                return SkillResult(
                    skill_name=spec.name,
                    status="success",
                    reason="success condition met",
                    state_before=state_before,
                    state_after=state_after,
                    trace=trace,
                    metrics=self._compute_metrics(state_before, state_after),
                )

            if loop_condition and evaluate_condition(loop_condition, state_after):
                break

        state_after = extract_state(last_events)
        return SkillResult(
            skill_name=spec.name,
            status="failure",
            reason="max iterations reached without success",
            state_before=state_before,
            state_after=state_after,
            trace=trace,
        )

    def _run_steps(self, spec: CompositeSkillSpec, state_before, trace):
        last_events = None

        for step in spec.steps:
            trace.append(f"START:{step.skill}")
            step_result, last_events = self._execute_step(step)
            trace.append(f"END:{step.skill}:{step_result}")

            if step_result == "abort":
                fallback_result = self._run_fallback(spec, state_before, trace)
                return "aborted", last_events, trace

        return "done", last_events, trace

    def _execute_step(self, step) -> Tuple[str, list]:
        if not self.registry.get_js_code(step.skill):
            return "skip_missing_skill", []

        programs = self._get_programs()
        call_code = f"await {step.skill}(bot);"

        deadline = time.time() + step.timeout_sec
        last_events = []
        retried = False

        while True:
            events = self.env.step(call_code, programs=programs)
            last_events = events
            state = extract_state(events)

            if evaluate_condition(step.until, state):
                return "success", events

            if time.time() >= deadline:
                if step.on_failure == "abort_to_fallback":
                    return "abort", events
                elif step.on_failure == "retry_once" and not retried:
                    retried = True
                    deadline = time.time() + step.timeout_sec
                    continue
                else:
                    return "timeout_continue", events

    def _run_fallback(self, spec: CompositeSkillSpec, state_before, trace) -> Optional[SkillResult]:
        if not spec.fallback:
            return None

        fb_skill = spec.fallback.get("skill")
        fb_condition = spec.fallback.get("condition", {})
        current_events = self.env.step("")
        current_state = extract_state(current_events)

        if fb_condition and not evaluate_condition(fb_condition, current_state):
            return None

        if not self.registry.get_js_code(fb_skill):
            return None

        trace.append(f"FALLBACK:{fb_skill}")
        events = self.env.step(f"await {fb_skill}(bot);", programs=self._get_programs())
        state_after = extract_state(events)

        return SkillResult(
            skill_name=spec.name,
            status="interrupted",
            reason=f"fallback executed: {fb_skill}",
            state_before=state_before,
            state_after=state_after,
            trace=trace,
        )

    def _compute_metrics(self, state_before: dict, state_after: dict) -> dict:
        return {
            "hp_delta":      state_after.get("hp_ratio", 0) - state_before.get("hp_ratio", 0),
            "enemies_killed": max(0, state_before.get("enemy_count", 0) - state_after.get("enemy_count", 0)),
            "survived":      state_after.get("hp_ratio", 0) > 0,
        }
