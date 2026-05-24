const { sleep } = require('../utils')

const POTION_NAMES = ['potion', 'splash_potion', 'golden_apple', 'enchanted_golden_apple']

const usePotionSafely = {
  name: 'use_potion_safely',

  precondition(state, policy) {
    const useHp = policy.thresholds?.potion_hp ?? 10
    return (
      state.self.hp <= useHp &&
      _hasPotionOrFood(state) &&
      // Only use if not in immediate melee danger
      state.enemies.every(e => e.distance > 3)
    )
  },

  score(state, policy) {
    const base = policy.tacticWeights?.use_potion_safely ?? 0.6
    const useHp = policy.thresholds?.potion_hp ?? 10
    const urgency = state.self.hp <= useHp - 4 ? 0.2 : 0
    return base + urgency
  },

  async run(bot, blackboard, policy, signal) {
    // Back away slightly to create safe distance before using
    bot.setControlState('back', true)
    await sleep(300, signal)
    bot.setControlState('back', false)

    // Equip and use potion/food
    const item = _findPotion(bot)
    if (!item) return { success: false, reason: 'no_potion' }

    try {
      await bot.equip(item, 'hand')
      bot.activateItem()
      await sleep(200, signal)
    } catch (err) {
      return { success: false, reason: err.message }
    }

    return { success: true }
  },

  interrupt(state, policy) {
    // Abort if enemy gets too close during potion use
    return state.enemies.some(e => e.distance < 2)
  },

  success(state, policy) {
    const useHp = policy.thresholds?.potion_hp ?? 10
    return state.self.hp > useHp
  },

  timeoutTicks: 20,
}

function _hasPotionOrFood(state) {
  // Checked at precondition time via inventory scan in perception
  // For now always returns true; refine with actual inventory check
  return true
}

function _findPotion(bot) {
  for (const item of bot.inventory.items()) {
    if (POTION_NAMES.some(n => item.name.includes(n))) return item
    if (item.name === 'cooked_beef' || item.name === 'bread') return item
  }
  return null
}

module.exports = usePotionSafely
