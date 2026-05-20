const EventEmitter = require('events')

// Single shared state store for all combat modules.
// All reads/writes go through this to avoid stale state between systems.
class Blackboard extends EventEmitter {
  constructor() {
    super()
    this.state = {
      self: {
        hp: 20,
        food: 20,
        weapon: null,
        hasShield: false,
        hasBow: false,
      },
      enemies: [], // sorted by distance
      terrain: {
        type: 'unknown',         // 'open_field' | 'semi_open' | 'enclosed'
        corridorNearby: false,
        coverNearby: false,
        highGroundNearby: false,
      },
      combat: {
        enemyCount: 0,
        surrounded: false,
        projectileIncoming: false,
        currentPolicy: null,
        currentSkill: null,
        policyUpdating: false,   // true while System 2 is generating a new policy
        policyUpdateReason: null,
        active: false,
        tickCount: 0,
      },
    }
  }

  // Deep-path setter: update('self.hp', 12)
  update(path, value) {
    const keys = path.split('.')
    let obj = this.state
    for (let i = 0; i < keys.length - 1; i++) {
      obj = obj[keys[i]]
    }
    const prev = obj[keys[keys.length - 1]]
    obj[keys[keys.length - 1]] = value
    this.emit('update', path, value, prev)
  }

  get(path) {
    const keys = path.split('.')
    let obj = this.state
    for (const key of keys) {
      obj = obj?.[key]
      if (obj === undefined) return undefined
    }
    return obj
  }

  // Deep clone of current state for safe snapshot passing
  snapshot() {
    return JSON.parse(JSON.stringify(this.state))
  }
}

module.exports = Blackboard
