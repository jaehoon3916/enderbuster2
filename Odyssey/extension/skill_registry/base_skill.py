from dataclasses import dataclass, field
from typing import Optional, List, Dict, Any


@dataclass
class SkillStep:
    skill: str
    until: Dict
    timeout_sec: float
    on_failure: str  # continue_next | retry_once | abort_to_fallback


@dataclass
class CompositeSkillSpec:
    name: str
    goal: str
    trigger: Dict
    steps: List[SkillStep]
    success_condition: Dict
    failure_condition: Dict
    interrupt_condition: Dict
    loop: Optional[Dict] = None
    fallback: Optional[Dict] = None
    status: str = "tentative"  # tentative | verified
    version: int = 1


@dataclass
class SkillResult:
    skill_name: str
    status: str  # success | failure | interrupted | timeout
    reason: str
    state_before: Dict[str, Any]
    state_after: Dict[str, Any]
    failure_step: Optional[str] = None
    metrics: Dict[str, Any] = field(default_factory=dict)
    trace: List[str] = field(default_factory=list)
