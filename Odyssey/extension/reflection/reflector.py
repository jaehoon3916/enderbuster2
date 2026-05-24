import json
from typing import Dict, Any, List

from langchain.schema import HumanMessage, SystemMessage
from odyssey.agents.llama import call_with_messages, ModelType

from ..skill_registry.base_skill import SkillResult
from ..memory.experience_store import ExperienceStore


SYSTEM_PROMPT = """You are a Minecraft combat skill reflector.
Given a skill execution result, decide how to update the skill library.

DECISION OPTIONS:
- SUCCESS_KEEP: The skill succeeded. No changes needed.
- CREATE_NEW: The skill has succeeded before but failed in this specific situation. We will create a new situation-specific composite skill without touching the existing one.
- OVERWRITE: The skill has never succeeded. Rewrite it completely with a new recipe.

Respond in JSON only. No explanation outside the JSON block.
{
  "decision": "SUCCESS_KEEP" | "CREATE_NEW" | "OVERWRITE",
  "root_cause": "one sentence explaining why the skill failed",
  "failure_step": "name of the step that caused failure, or null if success"
}"""


class Reflector:
    def __init__(self, model_name: str = ModelType.LLAMA3_8B_V3):
        self.model_name = model_name

    def analyze(
        self,
        goal: str,
        result: SkillResult,
        experience_store: ExperienceStore,
        available_skills: List[str],
    ) -> Dict[str, Any]:

        if result.status == "success":
            experience_store.save(goal, result, result.state_before, result.state_after)
            return {"decision": "SUCCESS_KEEP", "root_cause": None, "failure_step": None}

        has_success = experience_store.has_any_success(result.skill_name)
        summary = experience_store.get_failure_summary(result.skill_name)

        human_prompt = self._build_prompt(goal, result, has_success, summary, available_skills)

        msgs = [
            SystemMessage(content=SYSTEM_PROMPT),
            HumanMessage(content=human_prompt),
        ]

        try:
            response = call_with_messages(msgs, self.model_name)
            parsed = self._parse_response(response.content)
        except Exception as e:
            parsed = {
                "decision": "OVERWRITE" if not has_success else "CREATE_NEW",
                "root_cause": str(e),
                "failure_step": result.failure_step,
            }

        if parsed["decision"] not in ("SUCCESS_KEEP", "CREATE_NEW", "OVERWRITE"):
            parsed["decision"] = "OVERWRITE" if not has_success else "CREATE_NEW"

        # enforce the has_any_success rule regardless of LLM output
        if has_success and parsed["decision"] == "OVERWRITE":
            parsed["decision"] = "CREATE_NEW"
        if not has_success and parsed["decision"] == "CREATE_NEW":
            parsed["decision"] = "OVERWRITE"

        experience_store.save(goal, result, result.state_before, result.state_after)
        return parsed

    def _build_prompt(self, goal, result, has_success, summary, available_skills) -> str:
        return f"""Goal: {goal}
Skill used: {result.skill_name}
Has any prior success: {has_success}
Outcome: {result.status}
Reason: {result.reason}
Failure step: {result.failure_step}
Execution trace: {result.trace}

State before:
{json.dumps(result.state_before, indent=2)}

State after:
{json.dumps(result.state_after, indent=2)}

Failure summary (all past runs):
{json.dumps(summary, indent=2)}

Available skills: {available_skills}

Decide: SUCCESS_KEEP, CREATE_NEW, or OVERWRITE."""

    def _parse_response(self, content: str) -> Dict:
        start = content.find("{")
        end = content.rfind("}") + 1
        if start == -1 or end == 0:
            raise ValueError("No JSON found in response")
        return json.loads(content[start:end])
