// Policy Validator & Safety Filter
// Checks System 2 output before it reaches System 1.
// Hard rules block bad policies. Soft rules warn but allow.

const HARD_RULES = [
  {
    name: 'retreat_hp_range',
    check: p => p.thresholds?.retreat_hp >= 4 && p.thresholds?.retreat_hp <= 18,
    fix: p => { p.thresholds.retreat_hp = Math.max(4, Math.min(18, p.thresholds.retreat_hp)); return p },
    message: 'retreat_hp out of [4,18]',
  },
  {
    name: 'panic_lt_retreat',
    check: p => p.thresholds?.panic_hp < p.thresholds?.retreat_hp,
    fix: p => { p.thresholds.panic_hp = Math.max(1, p.thresholds.retreat_hp - 3); return p },
    message: 'panic_hp must be < retreat_hp',
  },
  {
    name: 'weights_in_range',
    check: p => Object.values(p.tacticWeights ?? {}).every(w => w >= 0 && w <= 1),
    fix: p => {
      for (const k of Object.keys(p.tacticWeights ?? {})) {
        p.tacticWeights[k] = Math.max(0, Math.min(1, p.tacticWeights[k]))
      }
      return p
    },
    message: 'tactic weights must be in [0, 1]',
  },
  {
    name: 'no_unknown_skills',
    check: (p, allowedSkillNames) => {
      const keys = Object.keys(p.tacticWeights ?? {})
      return keys.every(k => allowedSkillNames.has(k))
    },
    fix: (p, allowedSkillNames) => {
      for (const k of Object.keys(p.tacticWeights ?? {})) {
        if (!allowedSkillNames.has(k)) delete p.tacticWeights[k]
      }
      return p
    },
    message: 'policy references skill not in retrieved set',
  },
]

const SOFT_RULES = [
  {
    name: 'high_direct_attack_when_grouped',
    check: (p, state) =>
      state.combat.enemyCount < 3 ||
      (p.tacticWeights?.strafe_attack ?? 0) <= 0.75,
    message: 'strafe_attack weight is high with 3+ enemies',
  },
  {
    name: 'no_retreat_when_critical',
    check: (p, state) =>
      state.self.hp > p.thresholds?.panic_hp ||
      (p.tacticWeights?.retreat ?? 0) >= 0.5,
    message: 'retreat weight is low while HP is critical',
  },
]

class PolicyValidator {
  validate(rawPolicy, state, retrievedSkills) {
    if (!rawPolicy || typeof rawPolicy !== 'object') {
      return { ok: false, policy: null, errors: ['null or invalid policy'] }
    }

    let policy = JSON.parse(JSON.stringify(rawPolicy)) // clone
    const allowedSkillNames = new Set(retrievedSkills.map(s => s.name))
    // Safety baseline skills always allowed
    allowedSkillNames.add('retreat')
    allowedSkillNames.add('dodge_projectile')

    const errors = []
    const warnings = []

    // Apply hard rules (auto-fix where possible)
    for (const rule of HARD_RULES) {
      const passes = rule.check.length === 2
        ? rule.check(policy, allowedSkillNames)
        : rule.check(policy)

      if (!passes) {
        errors.push(rule.message)
        if (rule.fix) {
          policy = rule.fix.length === 2
            ? rule.fix(policy, allowedSkillNames)
            : rule.fix(policy)
          console.warn(`[Validator] fixed: ${rule.name}`)
        }
      }
    }

    // Check soft rules
    for (const rule of SOFT_RULES) {
      if (!rule.check(policy, state)) {
        warnings.push(rule.message)
        console.warn(`[Validator] warning: ${rule.message}`)
      }
    }

    // Re-run hard checks on fixed policy
    const stillBroken = HARD_RULES.filter(r => {
      const passes = r.check.length === 2
        ? r.check(policy, allowedSkillNames)
        : r.check(policy)
      return !passes
    })

    if (stillBroken.length > 0) {
      return { ok: false, policy: null, errors: stillBroken.map(r => r.message), warnings }
    }

    return { ok: true, policy, errors: [], warnings }
  }
}

module.exports = PolicyValidator
