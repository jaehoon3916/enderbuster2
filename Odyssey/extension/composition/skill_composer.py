import json
from typing import Dict, Any, List, Optional

from langchain.schema import HumanMessage, SystemMessage
from odyssey.agents.llama import call_with_messages, ModelType


SYSTEM_PROMPT = """You are a Minecraft combat skill composer.
Your job is to create a composite skill recipe in JSON format by combining existing verified skills.

STRICT RULES:
1. Only use skills from the provided available_skills list.
2. Never invent new primitive actions or reference skills not in the list.
3. Every step must have: skill, until, timeout_sec, on_failure.
4. on_failure must be one of: continue_next, retry_once, abort_to_fallback.
5. Include fallback, success_condition, failure_condition, interrupt_condition.
6. If loop is needed, always include max_iterations.
7. Keep the skill general enough to reuse, not specific to one episode.

Available condition variables and their meaning:
- hp_ratio: current HP / 20 (float 0.0-1.0)
- food_ratio: current food / 20 (float 0.0-1.0)
- enemy_count: number of nearby hostile mobs (int)
- nearest_enemy_distance: distance to nearest enemy (float)
- passable_directions: number of open movement directions 0-6 (int)
- equipped_weapon: name of held item (string)
- food_count: total food items in inventory (int)
- arrow_count: arrows in inventory (int)
- is_daytime: true if day/sunrise/sunset (bool)
- is_underground: true if y < 60 (bool)

Condition format:
  {"hp_ratio": {"lt": 0.3}}
  {"any": [{"enemy_count": {"eq": 0}}, {"hp_ratio": {"lt": 0.2}}]}
  {"all": [{"enemy_count": {"gte": 1}}, {"hp_ratio": {"gte": 0.5}}]}

Output JSON only. No explanation, no markdown. Start your response with { and end with }."""


class SkillComposer:
    def __init__(self, model_name: str = ModelType.LLAMA3_8B_V3):
        self.model_name = model_name

    def compose(
        self,
        goal: str,
        root_cause: str,
        failure_step: Optional[str],
        available_skills: List[str],
        current_state: Dict[str, Any],
        failure_summary: Dict[str, Any],
        overwrite: bool = False,
        original_name: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:

        human_prompt = self._build_prompt(
            goal, root_cause, failure_step,
            available_skills, current_state,
            failure_summary, overwrite, original_name
        )

        msgs = [
            SystemMessage(content=SYSTEM_PROMPT),
            HumanMessage(content=human_prompt),
        ]

        try:
            response = call_with_messages(msgs, self.model_name)
            return self._parse_response(response.content)
        except Exception as e:
            print(f"[SkillComposer] compose failed: {e}")
            return None

    def _build_prompt(
        self, goal, root_cause, failure_step,
        available_skills, current_state,
        failure_summary, overwrite, original_name
    ) -> str:
        mode = "OVERWRITE (same name, rewrite recipe)" if overwrite else "CREATE_NEW (new unique name)"
        name_hint = f"Use the exact name: {original_name}" if overwrite and original_name else "Choose a descriptive snake_case name."

        return f"""Goal: {goal}
Mode: {mode}
{name_hint}

Why the previous skill failed: {root_cause}
Failed at step: {failure_step}

Current game state:
{json.dumps(current_state, indent=2)}

Failure history:
{json.dumps(failure_summary, indent=2)}

Available skills you may use in steps:
{json.dumps(available_skills, indent=2)}

Compose a composite skill recipe JSON that achieves the goal and avoids the failure pattern above."""

    def _parse_response(self, content: str) -> Dict:
        start = content.find("{")
        end = content.rfind("}") + 1
        if start == -1 or end == 0:
            raise ValueError("No JSON in composer response")
        return json.loads(content[start:end])
