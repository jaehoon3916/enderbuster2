const { sleep } = require('../utils')

const shieldApproach = {
  name: 'shield_approach',

  precondition(state, policy) {
    return (
      state.self.hasShield &&
      state.enemies.some(e => e.type === 'archer') &&
      state.enemies[0]?.distance > 4
    )
  },

  score(state, policy) {
    const base = policy.tacticWeights?.shield_approach ?? 0.5
    const archerPresent = state.enemies.some(e => e.type === 'archer') ? 0.2 : 0
    return base + archerPresent
  },

  async run(bot, blackboard, policy, signal) {
    // Raise shield (right-click held item / offhand)
    try { bot.activateItem(true) } catch {} // true = offhand

    // Approach the nearest enemy while shielded
    const target = blackboard.state.enemies[0]
    if (!target) return { success: false, reason: 'no_target' }

    try {
      if (bot.pathfinder) {
        const { goals } = require('mineflayer-pathfinder')
        await bot.pathfinder.goto(
          new goals.GoalNear(target.position.x, target.position.y, target.position.z, 2),
          { signal }
        )
      } else {
        await bot.lookAt(target.entity.position)
        bot.setControlState('forward', true)
        await sleep(1500, signal)
        bot.setControlState('forward', false)
      }
    } catch {}

    try { bot.deactivateItem() } catch {}
    return { success: true }
  },

  interrupt(state, policy) {
    return !state.self.hasShield || state.enemies.every(e => e.type !== 'archer')
  },

  success(state) {
    return state.enemies[0]?.distance <= 3
  },

  timeoutTicks: 40,
}

module.exports = shieldApproach
