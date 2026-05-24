const { sleep } = require('../utils')

const focusLowHp = {
  name: 'focus_low_hp',

  precondition(state, policy) {
    // Only useful when there are multiple enemies and one is low HP
    return (
      state.enemies.length >= 2 &&
      state.enemies.some(e => e.hpEstimate <= 6)
    )
  },

  score(state, policy) {
    const base = policy.tacticWeights?.focus_low_hp ?? 0.5
    const target = _findTarget(state)
    if (!target) return 0
    // Extra score if the target is also close
    const distBonus = target.distance < 4 ? 0.15 : 0
    return base + distBonus
  },

  async run(bot, blackboard, policy, signal) {
    while (!signal.aborted) {
      const target = _findTarget(blackboard.state)
      if (!target) break

      await bot.lookAt(target.entity.position.offset(0, 1.6, 0))
      try { bot.attack(target.entity) } catch {}
      await sleep(625, signal)

      // If target died, break and let orchestrator reselect
      if (!blackboard.state.enemies.find(e => e.id === target.id)) break
    }

    return { success: true }
  },

  interrupt(state, policy) {
    // Bail out if we're in danger
    const panicHp = policy.thresholds?.panic_hp ?? 4
    return state.self.hp <= panicHp || state.combat.surrounded
  },

  success(state) {
    return !state.enemies.some(e => e.hpEstimate <= 6)
  },

  timeoutTicks: 25,
}

function _findTarget(state) {
  const forbidden = new Set(
    (state.combat.currentPolicy?.forbiddenActions ?? [])
      .filter(a => a.includes('chase'))
      .map(() => 'open_field_chase')
  )

  const lowHp = state.enemies
    .filter(e => e.hpEstimate <= 6)
    .sort((a, b) => a.hpEstimate - b.hpEstimate)

  // Skip if we'd have to chase into open field and that's forbidden
  const candidate = lowHp.find(e => {
    if (forbidden.has('open_field_chase') && e.distance > 6) return false
    return true
  })

  return candidate ?? null
}

module.exports = focusLowHp
