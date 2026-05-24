// Entity HP estimation.
// Priority: server-provided entity.health → damage-tracking fallback.

const ENTITY_MAX_HP = {
  zombie: 20, zombie_villager: 20, husk: 20, drowned: 20,
  skeleton: 20, stray: 20, wither_skeleton: 20,
  spider: 16, cave_spider: 12,
  creeper: 20,
  witch: 26,
  pillager: 24, vindicator: 24, ravager: 100,
  enderman: 40,
  phantom: 20,
  blaze: 20,
  ghast: 10,
  player: 20,
}

const RANGED_TYPES = new Set([
  'skeleton', 'stray', 'pillager', 'witch', 'ghast', 'blaze',
])

class EntityTracker {
  constructor(bot) {
    this.bot = bot
    // entityId -> { hitsReceived, lastSeenHealth }
    this._tracked = new Map()
    this._listeners = []
    this._setup()
  }

  _setup() {
    const onHurt = (entity) => {
      if (!entity || entity.id === this.bot.entity.id) return
      const entry = this._tracked.get(entity.id) || { hitsReceived: 0, lastSeenHealth: null }
      entry.hitsReceived += 1
      // If the server sends health, cache it immediately
      if (typeof entity.health === 'number') entry.lastSeenHealth = entity.health
      this._tracked.set(entity.id, entry)
    }

    const onDead = (entity) => {
      if (entity) this._tracked.delete(entity.id)
    }

    this.bot.on('entityHurt', onHurt)
    this.bot.on('entityDead', onDead)
    this._listeners = [['entityHurt', onHurt], ['entityDead', onDead]]
  }

  hpEstimate(entity) {
    // Server health is authoritative when present
    if (typeof entity.health === 'number') return entity.health

    const tracked = this._tracked.get(entity.id)
    if (tracked?.lastSeenHealth !== null && tracked?.lastSeenHealth !== undefined) {
      return tracked.lastSeenHealth
    }

    // Fallback: estimate from max HP and hits dealt to this entity
    const maxHp = ENTITY_MAX_HP[entity.name] ?? 20
    const hits = tracked?.hitsReceived ?? 0
    // Conservative: assume 3 dmg per hit (iron sword, unarmored)
    return Math.max(1, maxHp - hits * 3)
  }

  isRanged(entity) {
    return RANGED_TYPES.has(entity.name)
  }

  destroy() {
    for (const [event, fn] of this._listeners) {
      this.bot.removeListener(event, fn)
    }
  }
}

module.exports = EntityTracker
