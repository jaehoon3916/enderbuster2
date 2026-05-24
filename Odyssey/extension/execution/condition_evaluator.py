from typing import Dict, Any, List, Optional


HOSTILE_MOBS = {
    "zombie", "skeleton", "spider", "creeper", "enderman", "witch",
    "blaze", "ghast", "slime", "phantom", "drowned", "husk", "stray",
    "pillager", "vindicator", "ravager", "zombified_piglin", "piglin_brute"
}

FOOD_ITEMS = {
    "cooked_beef", "cooked_porkchop", "cooked_mutton", "cooked_chicken",
    "cooked_salmon", "cooked_cod", "bread", "apple", "golden_apple",
    "enchanted_golden_apple", "carrot", "potato", "baked_potato",
    "pumpkin_pie", "cookie", "melon_slice", "sweet_berries"
}


def _get_last_obs(events: List) -> Optional[Dict]:
    for event_type, event_data in reversed(events):
        if event_type == "observe" and "status" in event_data:
            return event_data
    return None


def extract_state(events: List) -> Dict[str, Any]:
    obs = _get_last_obs(events)
    if not obs:
        return {}

    status = obs.get("status", {})
    inventory = obs.get("inventory", {})
    voxels = obs.get("voxels", [])
    entities = status.get("entities", {})

    hostile_entities = {k: v for k, v in entities.items() if k in HOSTILE_MOBS}
    enemy_count = len(hostile_entities)
    nearest_enemy_distance = min(hostile_entities.values(), default=999)

    equipment = status.get("equipment", [None] * 6)
    hand_item = equipment[4] if len(equipment) > 4 else None

    food_count = sum(inventory.get(item, 0) for item in FOOD_ITEMS)

    passable = _count_passable_directions(voxels, status.get("position", {}))

    return {
        "hp_ratio":               status.get("health", 20) / 20.0,
        "food_ratio":             status.get("food", 20) / 20.0,
        "enemy_count":            enemy_count,
        "nearest_enemy_distance": nearest_enemy_distance,
        "passable_directions":    passable,
        "equipped_weapon":        hand_item,
        "food_count":             food_count,
        "arrow_count":            inventory.get("arrow", 0),
        "is_daytime":             status.get("timeOfDay", "day") in ("sunrise", "day", "noon", "sunset"),
        "is_underground":         status.get("position", {}).get("y", 64) < 60,
        "inventory_used":         status.get("inventoryUsed", 0),
    }


def _count_passable_directions(voxels: List, position: Dict) -> int:
    if not voxels:
        return 4
    # voxels is a flat list of block names around the bot
    # count non-solid adjacent blocks as passable (simplified)
    NON_SOLID = {"air", "water", "lava", "grass", "tall_grass", "fern"}
    passable = 0
    for block in voxels[:6]:
        if isinstance(block, str) and block.lower() in NON_SOLID:
            passable += 1
    return passable


OPS = {
    "gt":  lambda a, b: a > b,
    "gte": lambda a, b: a >= b,
    "lt":  lambda a, b: a < b,
    "lte": lambda a, b: a <= b,
    "eq":  lambda a, b: a == b,
    "neq": lambda a, b: a != b,
}


def evaluate_condition(condition: Dict, state: Dict[str, Any]) -> bool:
    if not condition:
        return False

    if "all" in condition:
        return all(evaluate_condition(c, state) for c in condition["all"])
    if "any" in condition:
        return any(evaluate_condition(c, state) for c in condition["any"])
    if "not" in condition:
        return not evaluate_condition(condition["not"], state)

    for var, op_dict in condition.items():
        value = state.get(var)
        if value is None:
            return False
        for op, threshold in op_dict.items():
            fn = OPS.get(op)
            if fn is None or not fn(value, threshold):
                return False
    return True
