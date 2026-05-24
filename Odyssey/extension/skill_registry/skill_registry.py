import json
import os
from typing import Dict, List, Optional, Any

from .base_skill import CompositeSkillSpec, SkillStep


HOSTILE_MOBS = {
    "zombie", "skeleton", "spider", "creeper", "enderman", "witch",
    "blaze", "ghast", "slime", "phantom", "drowned", "husk", "stray",
    "pillager", "vindicator", "ravager", "zombified_piglin", "piglin_brute"
}


class SkillRegistry:
    def __init__(self, primitive_dir: str, composite_dir: str):
        self.primitive_dir = primitive_dir   # skill_library/skill/primitive
        self.composite_dir = composite_dir   # extension/composite_skills/
        os.makedirs(composite_dir, exist_ok=True)

        self._primitives: Dict[str, str] = {}        # name → js code
        self._composites: Dict[str, CompositeSkillSpec] = {}  # name → spec
        self._success_log: Dict[str, int] = {}       # name → success count

        self._load_primitives()
        self._load_composites()

    def _load_primitives(self):
        for fname in os.listdir(self.primitive_dir):
            if not fname.endswith(".js"):
                continue
            name = fname[:-3]
            with open(os.path.join(self.primitive_dir, fname), "r") as f:
                self._primitives[name] = f.read()

    def _load_composites(self):
        for fname in os.listdir(self.composite_dir):
            if not fname.endswith(".json"):
                continue
            with open(os.path.join(self.composite_dir, fname), "r") as f:
                recipe = json.load(f)
            spec = self._recipe_to_spec(recipe)
            self._composites[spec.name] = spec

    def _recipe_to_spec(self, recipe: Dict) -> CompositeSkillSpec:
        steps = [
            SkillStep(
                skill=s["skill"],
                until=s["until"],
                timeout_sec=s.get("timeout_sec", 10),
                on_failure=s.get("on_failure", "continue_next"),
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

    def list_skill_names(self) -> List[str]:
        return list(self._primitives.keys()) + list(self._composites.keys())

    def is_composite(self, name: str) -> bool:
        return name in self._composites

    def get_js_code(self, name: str) -> Optional[str]:
        return self._primitives.get(name)

    def build_programs(self) -> str:
        """Concatenate all primitive JS definitions for use as env.step programs."""
        parts = []
        for code in self._primitives.values():
            parts.append(code)
        # also load control_primitives (killMob, waitForMobRemoved, etc.)
        ctrl_dir = os.path.join(
            os.path.dirname(__file__), "../../odyssey/control_primitives"
        )
        ctrl_dir = os.path.normpath(ctrl_dir)
        if os.path.isdir(ctrl_dir):
            for fname in os.listdir(ctrl_dir):
                if fname.endswith(".js"):
                    with open(os.path.join(ctrl_dir, fname)) as f:
                        parts.append(f.read())
        return "\n\n".join(parts)

    def get_composite_spec(self, name: str) -> Optional[CompositeSkillSpec]:
        return self._composites.get(name)

    def has_any_success(self, name: str) -> bool:
        return self._success_log.get(name, 0) > 0

    def record_success(self, name: str):
        self._success_log[name] = self._success_log.get(name, 0) + 1
        self._persist_success_log()

    def register(self, recipe: Dict[str, Any], overwrite: bool = False):
        name = recipe["name"]
        path = os.path.join(self.composite_dir, f"{name}.json")
        recipe["status"] = "tentative"
        with open(path, "w") as f:
            json.dump(recipe, f, indent=2)
        spec = self._recipe_to_spec(recipe)
        self._composites[name] = spec

    def promote(self, name: str):
        spec = self._composites.get(name)
        if not spec:
            return
        spec.status = "verified"
        self._save_spec(name, spec)

    def _save_spec(self, name: str, spec: CompositeSkillSpec):
        path = os.path.join(self.composite_dir, f"{name}.json")
        if not os.path.exists(path):
            return
        with open(path, "r") as f:
            recipe = json.load(f)
        recipe["status"] = spec.status
        with open(path, "w") as f:
            json.dump(recipe, f, indent=2)

    def _persist_success_log(self):
        path = os.path.join(self.composite_dir, "_success_log.json")
        with open(path, "w") as f:
            json.dump(self._success_log, f, indent=2)

    def list_skills_for_goal(self, goal_keyword: str) -> List[str]:
        results = []
        for name, spec in self._composites.items():
            if goal_keyword.lower() in spec.goal.lower():
                results.append(name)
        return results
