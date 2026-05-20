const { sleep } = require('../utils')

const moveToCorridor = {
  name: 'move_to_corridor',

  precondition(state, policy) {
    return (
      state.terrain.corridorNearby &&
      (state.combat.enemyCount >= 3 || state.combat.surrounded)
    )
  },

  score(state, policy) {
    const base = policy.tacticWeights?.move_to_corridor ?? 0.5
    const enemyPressure = state.combat.enemyCount >= 3 ? 0.25 : 0
    const surroundBonus = state.combat.surrounded ? 0.2 : 0
    return base + enemyPressure + surroundBonus
  },

  async run(bot, blackboard, policy, signal) {
    // TODO: find the actual corridor entry point via block scan
    // For now: sprint in the direction where corridor was detected
    // (terrain.js should return the entry Vec3 in a future version)

    bot.setControlState('sprint', true)

    if (bot.pathfinder) {
      // TODO: pass the corridor entry position from terrain perception
      // Placeholder: move forward 8 blocks
      const look = bot.entity.yaw
      const tx = bot.entity.position.x + Math.sin(-look) * 8
      const tz = bot.entity.position.z + Math.cos(-look) * 8
      try {
        const { goals } = require('mineflayer-pathfinder')
        await bot.pathfinder.goto(new goals.GoalXZ(tx, tz))
      } catch {}
    } else {
      bot.setControlState('forward', true)
      await sleep(1000, signal)
      bot.setControlState('forward', false)
    }

    bot.setControlState('sprint', false)
    return { success: true }
  },

  interrupt(state, policy) {
    // Already in a better position
    return !state.terrain.corridorNearby || state.combat.enemyCount < 2
  },

  success(state) {
    // Success when enemy count is manageable (funnel worked)
    return state.combat.enemyCount <= 1 || state.terrain.type === 'enclosed'
  },

  timeoutTicks: 50,
}

module.exports = moveToCorridor
