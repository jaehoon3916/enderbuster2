from typing import List, Dict, Any

from ..skill_registry.skill_registry import SkillRegistry
from ..execution.condition_evaluator import evaluate_condition


class SkillRetriever:
    def __init__(self, registry: SkillRegistry):
        self.registry = registry

    def retrieve(self, goal: str, state: Dict[str, Any]) -> List[str]:
        candidates = []

        for name, spec in self.registry._composites.items():
            if spec.status not in ("verified", "tentative"):
                continue
            trigger = spec.trigger
            if not trigger or evaluate_condition(trigger, state):
                candidates.append((name, spec))

        if not candidates:
            return self.registry.list_skill_names()

        # prefer verified over tentative
        candidates.sort(key=lambda x: (0 if x[1].status == "verified" else 1))
        return [name for name, _ in candidates]

    def best_match(self, goal: str, state: Dict[str, Any]) -> str:
        candidates = self.retrieve(goal, state)
        return candidates[0] if candidates else ""
