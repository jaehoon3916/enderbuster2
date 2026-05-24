const fs = require('fs')
const path = require('path')

const EPISODE_FILE = path.join(__dirname, '../../data/episode_memory.json')

class EpisodeMemory {
  constructor() {
    this._episodes = this._load()
  }

  save(episode) {
    // episode: { episodeId, enemySetup, terrain, initialPolicy, result,
    //            keyFailure, recommendedStrategy, ruleUpdate, damageTaken, kills }
    this._episodes.push({ ...episode, savedAt: new Date().toISOString() })
    this._persist()
  }

  // Return N most recent episodes, optionally filtered by similarity
  getRecent(n = 5, filter = {}) {
    let episodes = this._episodes
    if (filter.terrainType) {
      episodes = episodes.filter(e => e.terrain === filter.terrainType)
    }
    if (filter.enemyCountGte) {
      episodes = episodes.filter(e => (e.enemySetup?.enemyCount ?? 0) >= filter.enemyCountGte)
    }
    return episodes.slice(-n)
  }

  _load() {
    try {
      fs.mkdirSync(path.dirname(EPISODE_FILE), { recursive: true })
      return JSON.parse(fs.readFileSync(EPISODE_FILE, 'utf8'))
    } catch {
      return []
    }
  }

  _persist() {
    fs.writeFileSync(EPISODE_FILE, JSON.stringify(this._episodes, null, 2))
  }
}

module.exports = EpisodeMemory
