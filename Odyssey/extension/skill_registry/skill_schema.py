from typing import Dict, Any, List, Tuple

VALID_OPERATORS = {"gt", "gte", "lt", "lte", "eq", "neq"}
VALID_ON_FAILURE = {"continue_next", "retry_once", "abort_to_fallback"}


def validate_condition(cond: Any, path: str = "condition") -> List[str]:
    errors = []
    if not isinstance(cond, dict):
        errors.append(f"{path}: must be a dict")
        return errors

    if "all" in cond:
        for i, c in enumerate(cond["all"]):
            errors += validate_condition(c, f"{path}.all[{i}]")
    elif "any" in cond:
        for i, c in enumerate(cond["any"]):
            errors += validate_condition(c, f"{path}.any[{i}]")
    elif "not" in cond:
        errors += validate_condition(cond["not"], f"{path}.not")
    else:
        for var, op_dict in cond.items():
            if not isinstance(op_dict, dict):
                errors.append(f"{path}.{var}: operator must be a dict")
                continue
            for op in op_dict:
                if op not in VALID_OPERATORS:
                    errors.append(f"{path}.{var}: unknown operator '{op}'")
    return errors


def validate_recipe(recipe: Dict[str, Any], registry_skill_names: List[str]) -> Tuple[bool, List[str]]:
    errors = []

    for field in ("name", "goal", "steps", "success_condition", "failure_condition", "interrupt_condition"):
        if field not in recipe:
            errors.append(f"missing required field: {field}")

    if errors:
        return False, errors

    for i, step in enumerate(recipe.get("steps", [])):
        if "skill" not in step:
            errors.append(f"steps[{i}]: missing 'skill'")
        elif step["skill"] not in registry_skill_names:
            errors.append(f"steps[{i}]: skill '{step['skill']}' not in registry")

        if "until" not in step:
            errors.append(f"steps[{i}]: missing 'until'")
        else:
            errors += validate_condition(step["until"], f"steps[{i}].until")

        if "timeout_sec" not in step:
            errors.append(f"steps[{i}]: missing 'timeout_sec'")

        on_failure = step.get("on_failure", "continue_next")
        if on_failure not in VALID_ON_FAILURE:
            errors.append(f"steps[{i}]: invalid on_failure '{on_failure}'")

    loop = recipe.get("loop")
    if loop and "max_iterations" not in loop:
        errors.append("loop: missing 'max_iterations'")

    for field in ("success_condition", "failure_condition", "interrupt_condition"):
        errors += validate_condition(recipe.get(field, {}), field)

    fallback = recipe.get("fallback")
    if fallback:
        if "skill" not in fallback:
            errors.append("fallback: missing 'skill'")
        elif fallback["skill"] not in registry_skill_names:
            errors.append(f"fallback: skill '{fallback['skill']}' not in registry")

    return len(errors) == 0, errors
