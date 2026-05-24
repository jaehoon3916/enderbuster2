import json
import os
import uuid
from datetime import datetime
from typing import Dict, Any, List

from ..skill_registry.base_skill import SkillResult


class TrajectoryLogger:
    def __init__(self, log_dir: str):
        self.log_dir = log_dir
        os.makedirs(log_dir, exist_ok=True)

    def save(self, goal: str, result: SkillResult, state_before: Dict, state_after: Dict) -> str:
        episode_id = f"ep_{uuid.uuid4().hex[:8]}"
        record = {
            "episode_id": episode_id,
            "timestamp":  datetime.now().isoformat(),
            "goal":       goal,
            "skill_used": result.skill_name,
            "outcome":    result.status,
            "failure_step": result.failure_step,
            "state_before": state_before,
            "state_after":  state_after,
            "metrics":    result.metrics,
            "trace":      result.trace,
            "reason":     result.reason,
        }
        path = os.path.join(self.log_dir, f"{episode_id}.json")
        with open(path, "w") as f:
            json.dump(record, f, indent=2)
        return episode_id

    def load_all(self) -> List[Dict[str, Any]]:
        records = []
        for fname in os.listdir(self.log_dir):
            if not fname.endswith(".json") or fname.startswith("_"):
                continue
            with open(os.path.join(self.log_dir, fname), "r") as f:
                records.append(json.load(f))
        return records

    def load_by_skill(self, skill_name: str) -> List[Dict]:
        return [r for r in self.load_all() if r["skill_used"] == skill_name]

    def load_by_goal(self, goal_keyword: str) -> List[Dict]:
        return [r for r in self.load_all() if goal_keyword.lower() in r["goal"].lower()]
