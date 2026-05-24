const { classifyTerrain } = require('./terrain')
const EntityTracker = require('./entity')

const HOSTILE_MOB_NAMES = new Set([
  'zombie', 'zombie_villager', 'husk', 'drowned',
  'skeleton', 'stray', 'wither_skeleton',
  'spider', 'cave_spider',
  'creeper', 'witch',
  'pillager', 'vindicator', 'ravager',
  'enderman', 'phantom', 'blaze', 'ghast',
])

const PROJECTILE_NAMES = new Set(['arrow', 'spectral_arrow', 'fireball', 'small_fireball'])

class CombatPerception {
  constructor(bot, blackboard) {
    this.bot = bot
    this.blackboard = blackboard
    this.entityTracker = new EntityTracker(bot)
    this._lastTerrainPos = null
  }

  // Called every physics tick by System 1
  update() {
    this._updateSelf()
    this._updateEnemies()
    this._updateTerrainIfMoved()
    this._updateCombatFlags()
  }

  // Force terrain refresh (e.g., after teleport or large movement)
  refreshTerrain() {
    this.blackboard.state.terrain = classifyTerrain(this.bot)
    this._lastTerrainPos = this.bot.entity.position.clone()
  }

  _updateSelf() {
    const inv = this.bot.inventory
    this.blackboard.state.self = {
      hp: this.bot.health,
      food: this.bot.food,
      weapon: this.bot.heldItem?.name ?? null,
      hasShield: inv.items().some(i => i.name.includes('shield')),
      hasBow: inv.items().some(i => i.name === 'bow' || i.name === 'crossbow'),
    }
  }

  _updateEnemies() {
    const enemies = []

    for (const entity of Object.values(this.bot.entities)) {
      if (!this._isHostile(entity)) continue
      const dist = this.bot.entity.position.distanceTo(entity.position)
      if (dist > 24) continue

      enemies.push({
        id: entity.id,
        entity,
        type: this.entityTracker.isRanged(entity) ? 'archer' : 'melee',
        distance: Math.round(dist * 10) / 10,
        hpEstimate: this.entityTracker.hpEstimate(entity),
        position: entity.position,
      })
    }

    enemies.sort((a, b) => a.distance - b.distance)
    this.blackboard.state.enemies = enemies
  }

  _updateTerrainIfMoved() {
    const pos = this.bot.entity.position
    if (!this._lastTerrainPos || pos.distanceTo(this._lastTerrainPos) > 5) {
      this.blackboard.state.terrain = classifyTerrain(this.bot)
      this._lastTerrainPos = pos.clone()
    }
  }

  _updateCombatFlags() {
    const enemies = this.blackboard.state.enemies
    const pos = this.bot.entity.position
    const combat = this.blackboard.state.combat

    combat.enemyCount = enemies.length
    combat.surrounded = this._isSurrounded(enemies, pos)
    combat.projectileIncoming = this._projectileIncoming()
  }

  _isSurrounded(enemies, pos) {
    const close = enemies.filter(e => e.distance < 4)
    if (close.length < 3) return false

    const quadrants = { pp: false, pn: false, np: false, nn: false }
    for (const e of close) {
      const dx = e.position.x - pos.x
      const dz = e.position.z - pos.z
      if (dx >= 0 && dz >= 0) quadrants.pp = true
      if (dx >= 0 && dz < 0)  quadrants.pn = true
      if (dx < 0  && dz >= 0) quadrants.np = true
      if (dx < 0  && dz < 0)  quadrants.nn = true
    }
    return Object.values(quadrants).filter(Boolean).length >= 3
  }

  _projectileIncoming() {
    for (const entity of Object.values(this.bot.entities)) {
      if (!PROJECTILE_NAMES.has(entity.name)) continue
      const dist = this.bot.entity.position.distanceTo(entity.position)
      if (dist < 8) return true
    }
    return false
  }

  _isHostile(entity) {
    return entity?.type === 'mob' && HOSTILE_MOB_NAMES.has(entity.name)
  }

  destroy() {
    this.entityTracker.destroy()
  }
}

module.exports = CombatPerception
