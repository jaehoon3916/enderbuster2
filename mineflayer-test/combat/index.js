// CombatModule — plug-in entry point for General Agent.
// Usage:
//   const CombatModule = require('./combat')
//   const combat = new CombatModule(bot)
//   combat.attach()  // start listening for enemies
//   const result = await combat.waitForResult()

const CombatOrchestrator = require('./orchestrator')

const DETECTION_RADIUS = 16

class CombatModule {
  constructor(bot, options = {}) {
    this.bot = bot
    this.orchestrator = new CombatOrchestrator(bot, options)
    this._detectionEnabled = false
    this._pendingResult = null
    this._resultResolvers = []
    this._listeners = []
  }

  // Start passive enemy detection. Call once after bot spawns.
  attach() {
    if (this._detectionEnabled) return
    this._detectionEnabled = true

    const onEntitySpawn = (entity) => {
      if (!this.orchestrator.isActive() && this._isNearbyHostile(entity)) {
        this._startCombat()
      }
    }

    const onHurt = (attacker) => {
      if (!this.orchestrator.isActive()) {
        this._startCombat()
      }
    }

    const onEntityDead = (entity) => {
      if (this.orchestrator.isActive()) {
        this.orchestrator.onKill(entity)
        // Check if all enemies cleared
        if (this._noEnemiesNearby()) {
          this._endCombat()
        }
      }
    }

    this.bot.on('entitySpawn', onEntitySpawn)
    this.bot.on('entityHurt', onHurt) // bot.entity hurt fires when we're hit
    this.bot.on('entityDead', onEntityDead)

    this._listeners = [
      ['entitySpawn', onEntitySpawn],
      ['entityHurt', onHurt],
      ['entityDead', onEntityDead],
    ]
  }

  detach() {
    for (const [event, fn] of this._listeners) {
      this.bot.removeListener(event, fn)
    }
    this._listeners = []
    this._detectionEnabled = false
  }

  // Manually trigger combat (e.g., General Agent detects threat from game state)
  async startCombat(missionContext = {}) {
    if (this.orchestrator.isActive()) return
    await this.orchestrator.activate(missionContext)
  }

  // Manually end combat
  async stopCombat() {
    if (!this.orchestrator.isActive()) return null
    const result = await this.orchestrator.deactivate()
    this._resolveResult(result)
    return result
  }

  // Await the result of the current or next combat session
  waitForResult() {
    if (this._pendingResult) return Promise.resolve(this._pendingResult)
    return new Promise(resolve => this._resultResolvers.push(resolve))
  }

  isActive() {
    return this.orchestrator.isActive()
  }

  // ─── Internal ──────────────────────────────────────────────────────────────

  _startCombat(missionContext = {}) {
    console.log('[CombatModule] enemy detected — activating combat module')
    this.orchestrator.activate(missionContext).catch(console.error)
  }

  _endCombat() {
    this.orchestrator.deactivate().then(result => {
      if (result) this._resolveResult(result)
    }).catch(console.error)
  }

  _resolveResult(result) {
    this._pendingResult = result
    for (const resolve of this._resultResolvers) resolve(result)
    this._resultResolvers = []
    // Clear after next tick so caller can read it
    setImmediate(() => { this._pendingResult = null })
  }

  _isNearbyHostile(entity) {
    if (!entity || entity.type !== 'mob') return false
    const dist = this.bot.entity.position.distanceTo(entity.position)
    return dist <= DETECTION_RADIUS
  }

  _noEnemiesNearby() {
    return !Object.values(this.bot.entities).some(e => this._isNearbyHostile(e))
  }
}

module.exports = CombatModule
