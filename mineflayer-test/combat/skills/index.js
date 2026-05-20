// Skill registry — all available combat skills
const strafeAttack = require('./strafeAttack')
const retreat = require('./retreat')
const shieldApproach = require('./shieldApproach')
const moveToCorridor = require('./moveToCorridor')
const focusLowHp = require('./focusLowHp')
const dodgeProjectile = require('./dodgeProjectile')
const usePotionSafely = require('./usePotionSafely')

const ALL_SKILLS = [
  strafeAttack,
  retreat,
  shieldApproach,
  moveToCorridor,
  focusLowHp,
  dodgeProjectile,
  usePotionSafely,
]

const SKILL_MAP = Object.fromEntries(ALL_SKILLS.map(s => [s.name, s]))

module.exports = { ALL_SKILLS, SKILL_MAP }
