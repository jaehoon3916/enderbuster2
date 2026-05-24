const fs = require('fs')
const path = require('path')

const LOG_DIR = path.join(__dirname, '../../data/trajectory_logs')

class TrajectoryLog {
  constructor() {
    this._entries = []
    this._episodeId = null
    fs.mkdirSync(LOG_DIR, { recursive: true })
  }

  startEpisode(episodeId) {
    this._episodeId = episodeId
    this._entries = []
  }

  // Called each tick by orchestrator
  record(state) {
    if (!this._episodeId) return
    const enemy = state.enemies[0]
    this._entries.push({
      tick: state.combat.tickCount,
      selfHp: state.self.hp,
      enemyCount: state.combat.enemyCount,
      nearestEnemyDist: enemy?.distance ?? null,
      enemyHpEstimate: enemy?.hpEstimate ?? null,
      terrain: state.terrain.type,
      surrounded: state.combat.surrounded,
      projectileIncoming: state.combat.projectileIncoming,
      currentPolicy: state.combat.currentPolicy?.name ?? null,
      currentSkill: state.combat.currentSkill,
    })
  }

  finishEpisode() {
    if (!this._episodeId || this._entries.length === 0) return null
    const log = {
      episodeId: this._episodeId,
      recordedAt: new Date().toISOString(),
      tickCount: this._entries.length,
      entries: this._entries,
    }
    const file = path.join(LOG_DIR, `${this._episodeId}.json`)
    fs.writeFileSync(file, JSON.stringify(log, null, 2))
    this._episodeId = null
    this._entries = []
    return log
  }

  getEntries() {
    return this._entries
  }
}

module.exports = TrajectoryLog
