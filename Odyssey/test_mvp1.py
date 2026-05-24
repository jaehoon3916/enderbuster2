"""
MVP 1 test: run example_cave_combat.json directly against the local MC server.
Bypasses trigger matching — forces execution of the skill as-is.
"""
import json
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from odyssey.env import VoyagerEnv
from extension.skill_registry.skill_registry import SkillRegistry
from extension.skill_registry.base_skill import CompositeSkillSpec, SkillStep
from extension.execution.composite_executor import CompositeExecutor
from extension.execution.condition_evaluator import extract_state
from extension.execution.trajectory_logger import TrajectoryLogger

import json as _json
with open("./conf/config.json") as _f:
    _cfg = _json.load(_f)

MC_HOST    = _cfg.get("MC_SERVER_HOST", "localhost")
MC_PORT    = int(_cfg.get("MC_SERVER_PORT", 62707))
NODE_PORT  = int(_cfg.get("NODE_SERVER_PORT", 3000))
SKILL_FILE = "./extension/composite_skills/example_cave_combat.json"
LOG_DIR    = "./extension/logs"

def load_spec(path: str) -> CompositeSkillSpec:
    with open(path) as f:
        recipe = json.load(f)
    steps = [
        SkillStep(
            skill=s["skill"],
            until=s["until"],
            timeout_sec=s["timeout_sec"],
            on_failure=s["on_failure"],
        )
        for s in recipe["steps"]
    ]
    return CompositeSkillSpec(
        name=recipe["name"],
        goal=recipe["goal"],
        trigger=recipe.get("trigger", {}),
        steps=steps,
        success_condition=recipe["success_condition"],
        failure_condition=recipe["failure_condition"],
        interrupt_condition=recipe["interrupt_condition"],
        loop=recipe.get("loop"),
        fallback=recipe.get("fallback"),
        status=recipe.get("status", "tentative"),
        version=recipe.get("version", 1),
    )


def main():
    print("[MVP1] Connecting to Minecraft server...")
    env = VoyagerEnv(
        mc_host=MC_HOST,
        mc_port=MC_PORT,
        server_host="http://127.0.0.1",
        server_port=NODE_PORT,
    )

    print("[MVP1] Resetting environment...")
    events = env.reset(
        options={
            "mode": "hard",
            "wait_ticks": 20,
        }
    )
    state = extract_state(events)
    print(f"[MVP1] Initial state: {state}")

    print("[MVP1] Loading composite skill...")
    registry = SkillRegistry(
        primitive_dir="./skill_library/skill/primitive",
        composite_dir="./extension/composite_skills",
    )
    spec = load_spec(SKILL_FILE)

    logger = TrajectoryLogger(log_dir=LOG_DIR)
    executor = CompositeExecutor(env, registry)

    print(f"[MVP1] Executing skill: {spec.name}")
    result = executor.execute(spec)

    episode_id = logger.save(
        goal=spec.goal,
        result=result,
        state_before=state,
        state_after=extract_state(env.step("")),
    )

    print("\n=== RESULT ===")
    print(f"  status       : {result.status}")
    print(f"  reason       : {result.reason}")
    print(f"  failure_step : {result.failure_step}")
    print(f"  trace        : {result.trace}")
    print(f"  episode_id   : {episode_id}")
    print("==============")

    env.close()


if __name__ == "__main__":
    main()
