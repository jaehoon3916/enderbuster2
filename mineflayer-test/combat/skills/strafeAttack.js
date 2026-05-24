// Template skill — use this as the pattern for all other skills.
const { sleep, perpendicular } = require('../utils')

const strafeAttack = {
  name: 'strafe_attack',

  precondition(state, policy) {
    const nearest = state.enemies[0]
    return !!nearest && nearest.distance > 1.5 && nearest.distance < 4.5
  },

  score(state, policy) {
    const base = policy.tacticWeights?.strafe_attack ?? 0.5
    // Strafe is risky when surrounded — lower score
    const penalty = state.combat.surrounded ? 0.3 : 0
    return base - penalty
  },

  // signal: AbortSignal — check signal.aborted in loops to handle interrupts
  async run(bot, blackboard, policy, signal) {
    const target = blackboard.state.enemies[0]?.entity
    if (!target) return { success: false, reason: 'no_target' }

    let strafeDir = 1
    let lastAttackTime = 0
    const ATTACK_COOLDOWN_MS = 625 // ~1.6/s (sword speed 4)

    while (!signal.aborted) {
      const state = blackboard.state
      const enemy = state.enemies[0]
      if (!enemy) break

      // Look at enemy
      await bot.lookAt(enemy.entity.position.offset(0, 1.6, 0))

      // Attack if cooldown elapsed
      const now = Date.now()
      if (now - lastAttackTime >= ATTACK_COOLDOWN_MS) {
        try { bot.attack(enemy.entity) } catch {}
        lastAttackTime = now
      }

      // Strafe perpendicular to enemy direction
      const dx = enemy.position.x - bot.entity.position.x
      const dz = enemy.position.z - bot.entity.position.z
      const perp = perpendicular(dx, dz)

      bot.entity.velocity.x += perp.x * strafeDir * 0.25
      bot.entity.velocity.z += perp.z * strafeDir * 0.25

      // Reverse strafe direction every ~600ms
      if (Math.floor(now / 600) % 2 === 0) strafeDir = 1
      else strafeDir = -1

      await sleep(50, signal) // one game tick
    }

    bot.setControlState('forward', false)
    return { success: blackboard.state.enemies.length === 0 }
  },

  interrupt(state, policy) {
    const panicHp = policy.thresholds?.panic_hp ?? 4
    return state.self.hp <= panicHp || state.combat.projectileIncoming
  },

  success(state) {
    return state.enemies.length === 0
  },

  timeoutTicks: 30,
}

module.exports = strafeAttack
