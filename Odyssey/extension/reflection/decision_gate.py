from typing import Dict, Any

from ..skill_registry.skill_registry import SkillRegistry
from ..memory.experience_store import ExperienceStore
from ..composition.skill_composer import SkillComposer
from ..composition.skill_validator import SkillValidator


class DecisionGate:
    def __init__(
        self,
        skill_registry: SkillRegistry,
        experience_store: ExperienceStore,
        skill_composer: SkillComposer,
        skill_validator: SkillValidator,
    ):
        self.registry = skill_registry
        self.experience = experience_store
        self.composer = skill_composer
        self.validator = skill_validator

    def handle(self, goal: str, reflection: Dict[str, Any], current_state: Dict) -> Dict[str, Any]:
        decision = reflection["decision"]

        if decision == "SUCCESS_KEEP":
            return {"action": "none", "detail": "skill kept as is"}

        if decision in ("CREATE_NEW", "OVERWRITE"):
            return self._compose_and_register(
                goal=goal,
                reflection=reflection,
                current_state=current_state,
                overwrite=(decision == "OVERWRITE"),
            )

        return {"action": "none", "detail": f"unknown decision: {decision}"}

    def _compose_and_register(
        self, goal: str, reflection: Dict, current_state: Dict, overwrite: bool
    ) -> Dict[str, Any]:
        available = self.registry.list_skill_names()
        failure_summary = self.experience.get_failure_summary(
            reflection.get("skill_name", "")
        )

        recipe = self.composer.compose(
            goal=goal,
            root_cause=reflection.get("root_cause", ""),
            failure_step=reflection.get("failure_step"),
            available_skills=available,
            current_state=current_state,
            failure_summary=failure_summary,
            overwrite=overwrite,
            original_name=reflection.get("skill_name") if overwrite else None,
        )

        if recipe is None:
            return {"action": "compose_failed", "detail": "composer returned None"}

        ok, errors = self.validator.validate(recipe, available)
        if not ok:
            return {"action": "validation_failed", "detail": errors, "recipe": recipe}

        self.registry.register(recipe, overwrite=overwrite)
        action = "overwritten" if overwrite else "created"
        return {"action": action, "skill_name": recipe["name"], "recipe": recipe}
