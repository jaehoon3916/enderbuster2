const { sleep } = require('../utils')

const retreat = {
  name: 'retreat',

  precondition(state, policy) {
    const retreatHp = policy.thresholds?.retreat_hp ?? 8
    return (
      state.self.hp <= retreatHp ||
      state.combat.surrounded ||
      (state.combat.projectileIncoming && state.self.hp <= retreatHp + 2)
    )
  },

  score(state, policy) {
    const base = policy.tacticWeights?.retreat ?? 0.5
    const retreatHp = policy.thresholds?.retreat_hp ?? 8
    const panicHp = policy.thresholds?.panic_hp ?? 4

    let urgency = 0
    if (state.self.hp <= panicHp) urgency += 0.5
    else if (state.self.hp <= retreatHp) urgency += 0.25
    if (state.combat.surrounded) urgency += 0.2
    if (state.combat.projectileIncoming) urgency += 0.1

    return base + urgency
  },

  async run(bot, blackboard, policy, signal) {
    const nearest = blackboard.state.enemies[0]
    if (!nearest) return { success: true }

    bot.setControlState('sprint', true)

    // Move away from the closest enemy cluster centroid
    const enemies = blackboard.state.enemies.slice(0, 3)
    let cx = 0, cz = 0
    for (const e of enemies) { cx += e.position.x; cz += e.position.z }
    cx /= enemies.length; cz /= enemies.length

    const dx = bot.entity.position.x - cx
    const dz = bot.entity.position.z - cz
    const len = Math.sqrt(dx * dx + dz * dz) || 1
    const targetX = bot.entity.position.x + (dx / len) * 8
    const targetZ = bot.entity.position.z + (dz / len) * 8

    try {
      if (bot.pathfinder) {
        const { goals } = require('mineflayer-pathfinder')
        await bot.pathfinder.goto(new goals.GoalXZ(targetX, targetZ))
      } else {
        // Fallback: look away from enemies and sprint
        await bot.lookAt({
          x: bot.entity.position.x - dx,
          y: bot.entity.position.y,
          z: bot.entity.position.z - dz,
        })
        bot.setControlState('forward', true)
        await sleep(1200, signal)
        bot.setControlState('forward', false)
      }
    } catch {}

    bot.setControlState('sprint', false)
    return { success: true }
  },

  interrupt(state, policy) {
    const retreatHp = policy.thresholds?.retreat_hp ?? 8
    // Stop retreating once safe
    return state.self.hp > retreatHp + 2 &&
      !state.combat.surrounded &&
      state.enemies.every(e => e.distance > 10)
  },

  success(state) {
    return state.enemies.every(e => e.distance > 10)
  },

  timeoutTicks: 60,
}

module.exports = retreat
