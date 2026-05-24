from typing import Dict, Any, List, Tuple
from ..skill_registry.skill_schema import validate_recipe


class SkillValidator:
    def validate(self, recipe: Dict[str, Any], available_skills: List[str]) -> Tuple[bool, List[str]]:
        return validate_recipe(recipe, available_skills)
