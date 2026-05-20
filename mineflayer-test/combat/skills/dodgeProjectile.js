const { sleep } = require('../utils')

const dodgeProjectile = {
  name: 'dodge_projectile',

  precondition(state, policy) {
    return state.combat.projectileIncoming
  },

  score(state, policy) {
    // High priority when projectile detected
    return state.combat.projectileIncoming ? 0.9 : 0
  },

  async run(bot, blackboard, policy, signal) {
    if (blackboard.state.self.hasShield) {
      // Raise shield to block
      try { bot.activateItem(true) } catch {}
      await sleep(500, signal)
      try { bot.deactivateItem() } catch {}
    } else {
      // Dodge: strafe randomly left or right
      const dir = Math.random() > 0.5 ? 'left' : 'right'
      bot.setControlState(dir, true)
      bot.setControlState('sprint', true)
      await sleep(400, signal)
      bot.setControlState(dir, false)
      bot.setControlState('sprint', false)
    }

    return { success: true }
  },

  interrupt(state, policy) {
    return !state.combat.projectileIncoming
  },

  success(state) {
    return !state.combat.projectileIncoming
  },

  timeoutTicks: 10,
}

module.exports = dodgeProjectile
