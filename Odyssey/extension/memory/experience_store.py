import json
import os
import math
from typing import Dict, List, Any, Optional

from ..execution.trajectory_logger import TrajectoryLogger


class ExperienceStore:
    def __init__(self, log_dir: str):
        self.logger = TrajectoryLogger(log_dir)
        self._success_counts: Dict[str, int] = {}
        self._load_success_counts()

    def _load_success_counts(self):
        for record in self.logger.load_all():
            if record["outcome"] == "success":
                name = record["skill_used"]
                self._success_counts[name] = self._success_counts.get(name, 0) + 1

    def has_any_success(self, skill_name: str) -> bool:
        return self._success_counts.get(skill_name, 0) > 0

    def save(self, goal: str, result, state_before: Dict, state_after: Dict) -> str:
        from ..skill_registry.base_skill import SkillResult
        episode_id = self.logger.save(goal, result, state_before, state_after)
        if result.status == "success":
            self._success_counts[result.skill_name] = \
                self._success_counts.get(result.skill_name, 0) + 1
        return episode_id

    def find_similar(self, state: Dict[str, Any], skill_name: str, top_k: int = 3) -> List[Dict]:
        all_records = self.logger.load_by_skill(skill_name)
        if not all_records:
            return []

        scored = []
        for record in all_records:
            score = self._state_similarity(state, record.get("state_before", {}))
            scored.append((score, record))

        scored.sort(key=lambda x: x[0], reverse=True)
        return [r for _, r in scored[:top_k]]

    def _state_similarity(self, a: Dict, b: Dict) -> float:
        keys = ["hp_ratio", "enemy_count", "passable_directions", "food_count"]
        total, count = 0.0, 0
        for k in keys:
            if k in a and k in b:
                diff = abs(float(a[k]) - float(b[k]))
                total += 1.0 / (1.0 + diff)
                count += 1
        return total / count if count > 0 else 0.0

    def get_failure_summary(self, skill_name: str) -> Dict[str, Any]:
        records = self.logger.load_by_skill(skill_name)
        failures = [r for r in records if r["outcome"] != "success"]
        if not failures:
            return {}

        failure_steps = [r["failure_step"] for r in failures if r.get("failure_step")]
        most_common_step = max(set(failure_steps), key=failure_steps.count) if failure_steps else None

        return {
            "total_attempts": len(records),
            "failure_count":  len(failures),
            "success_count":  len(records) - len(failures),
            "most_common_failure_step": most_common_step,
            "recent_failures": failures[-3:],
        }
