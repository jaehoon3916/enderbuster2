const TrajectoryLog = require('./trajectoryLog')
const EpisodeMemory = require('./episodeMemory')
const StrategyMemory = require('./strategyMemory')
const defaultStrategies = require('./defaultStrategies.json')

class CombatMemory {
  constructor() {
    this.trajectory = new TrajectoryLog()
    this.episodes = new EpisodeMemory()
    this.strategy = new StrategyMemory(defaultStrategies)
  }

  startEpisode(episodeId) {
    this.trajectory.startEpisode(episodeId)
  }

  recordTick(state) {
    this.trajectory.record(state)
  }

  finishEpisode(episodeSummary) {
    const log = this.trajectory.finishEpisode()
    if (episodeSummary) {
      this.episodes.save(episodeSummary)
    }
    return log
  }
}

module.exports = CombatMemory
