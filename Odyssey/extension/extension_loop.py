"""
Odyssey extension main loop.
Drop-in replacement for the critic_agent step.
"""
from odyssey.agents.llama import ModelType

from .skill_registry.skill_registry import SkillRegistry
from .execution.composite_executor import CompositeExecutor
from .execution.condition_evaluator import extract_state
from .memory.experience_store import ExperienceStore
from .reflection.reflector import Reflector
from .reflection.decision_gate import DecisionGate
from .composition.skill_composer import SkillComposer
from .composition.skill_validator import SkillValidator
from .composition.skill_retriever import SkillRetriever


class ExtensionLoop:
    def __init__(
        self,
        env,
        primitive_dir: str = "./skill_library/skill/primitive",
        composite_dir: str = "./extension/composite_skills",
        log_dir: str = "./extension/logs",
        model_name: str = ModelType.LLAMA3_8B_V3,
        programs: str = "old",
    ):
        self.env = env

        self.registry = SkillRegistry(
            primitive_dir=primitive_dir,
            composite_dir=composite_dir,
        )
        self.experience = ExperienceStore(log_dir=log_dir)

        composer = SkillComposer(model_name=model_name)
        validator = SkillValidator()

        self.reflector = Reflector(model_name=model_name)
        self.gate = DecisionGate(self.registry, self.experience, composer, validator)
        self.retriever = SkillRetriever(self.registry)
        self.executor = CompositeExecutor(env, self.registry, programs=programs)

    def run(self, goal: str) -> dict:
        initial_events = self.env.step("")
        state = extract_state(initial_events)

        skill_name = self.retriever.best_match(goal, state)
        if not skill_name:
            return {"status": "error", "reason": "no skill found for goal"}

        if self.registry.is_composite(skill_name):
            spec = self.registry.get_composite_spec(skill_name)
            result = self.executor.execute(spec)
        else:
            return {"status": "error", "reason": f"{skill_name} is a primitive, use Odyssey directly"}

        reflection = self.reflector.analyze(
            goal=goal,
            result=result,
            experience_store=self.experience,
            available_skills=self.registry.list_skill_names(),
        )
        reflection["skill_name"] = skill_name

        gate_result = self.gate.handle(
            goal=goal,
            reflection=reflection,
            current_state=extract_state(self.env.step("")),
        )

        if result.status == "success":
            self.registry.record_success(skill_name)

        return {
            "skill_used":  skill_name,
            "outcome":     result.status,
            "reflection":  reflection,
            "gate_action": gate_result,
        }
