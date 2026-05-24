// System 3: Strategic Planner & Reflector
// Runs OFFLINE: before combat (load constraints) and after combat (reflect + update memory).
// Pre-built strategy memory is loaded at init, so cold-start is covered.

class StrategicReflector {
  constructor(memory) {
    this.memory = memory // CombatMemory instance
  }

  // Called at combat start — returns strategic constraints for System 2
  getConstraintsForState(state) {
    return this.memory.strategy.getConstraintsForState(state)
  }

  // Called after combat ends — reflects on the trajectory and updates memory
  async reflect(trajectoryLog, combatResult, missionContext) {
    if (!trajectoryLog || trajectoryLog.entries.length === 0) return null

    const episode = this._summarizeEpisode(trajectoryLog, combatResult, missionContext)
    const ruleUpdates = this._extractRuleUpdates(trajectoryLog, combatResult)

    // Save episode
    this.memory.episodes.save(episode)

    // Update strategy memory with learned rules
    for (const rule of ruleUpdates) {
      this.memory.strategy.upsert(rule)
    }

    // TODO: LLM으로 교체할 부분 — 현재는 규칙 기반 임시 구현
    // LLM이 붙으면: 틱 로그 전체를 LLM에 넘기고 트리거 조건 조정값을 자유롭게 판단하게 함
    const triggerUpdates = this._evaluateTriggers(trajectoryLog, combatResult)
    if (Object.keys(triggerUpdates).length > 0) {
      this.memory.strategy.updateTriggerConfig(triggerUpdates)
      this._log(`trigger config updated: ${JSON.stringify(triggerUpdates)}`)
    }

    this._log(`reflected on episode ${episode.episodeId}: ${combatResult.outcome}`)
    return { episode, ruleUpdates, triggerUpdates }
  }

  _summarizeEpisode(log, result, mission) {
    const entries = log.entries
    const first = entries[0]
    const last = entries[entries.length - 1]

    // Determine the predominant terrain and policy used
    const terrainCounts = {}
    const policyCounts = {}
    for (const e of entries) {
      terrainCounts[e.terrain] = (terrainCounts[e.terrain] ?? 0) + 1
      if (e.currentPolicy) policyCounts[e.currentPolicy] = (policyCounts[e.currentPolicy] ?? 0) + 1
    }
    const terrain = _maxKey(terrainCounts)
    const dominantPolicy = _maxKey(policyCounts)

    // Detect failure pattern
    const keyFailure = this._detectFailure(entries, result)

    return {
      episodeId: log.episodeId,
      enemySetup: {
        enemyCount: first.enemyCount,
      },
      terrain,
      initialPolicy: first.currentPolicy,
      dominantPolicy,
      result: result.outcome,
      survived: result.survived,
      kills: result.kills ?? 0,
      damageTaken: first.selfHp - last.selfHp,
      ticksElapsed: entries.length,
      keyFailure,
      missionContext: mission?.combatObjective ?? null,
    }
  }

  _detectFailure(entries, result) {
    if (result.survived) return null

    // Check common failure patterns
    const gotSurrounded = entries.some(e => e.surrounded && e.selfHp <= 8)
    const chased = entries.some((e, i) => {
      if (i === 0) return false
      return e.currentSkill === 'focus_low_hp' && e.surrounded
    })
    const noRetreat = entries.every(e => e.currentSkill !== 'retreat')

    if (chased) return 'chased_low_hp_enemy_while_surrounded'
    if (gotSurrounded && noRetreat) return 'failed_to_retreat_when_surrounded'
    return 'general_combat_loss'
  }

  _extractRuleUpdates(log, result) {
    const updates = []
    const entries = log.entries
    const failure = this._detectFailure(entries, result)

    if (!result.survived && failure === 'chased_low_hp_enemy_while_surrounded') {
      updates.push({
        ruleId: 'learned_no_chase_when_surrounded',
        description: 'Do not chase low-HP enemies when surrounded (learned from failure)',
        condition: {
          surrounded: true,
          enemyCountGte: 2,
        },
        recommendation: {
          forbiddenActions: ['chase_low_hp_enemy_into_open_field'],
          increaseWeights: ['retreat', 'move_to_corridor'],
          decreaseWeights: ['focus_low_hp'],
        },
        confidence: 0.65,
        source: 'reflection',
      })
    }

    if (!result.survived && failure === 'failed_to_retreat_when_surrounded') {
      updates.push({
        ruleId: 'learned_early_retreat_when_surrounded',
        description: 'Retreat earlier when surrounded (learned from failure)',
        condition: { surrounded: true },
        recommendation: {
          increaseWeights: ['retreat'],
          decreaseWeights: ['strafe_attack'],
        },
        thresholdOverrides: { retreat_hp: 12 },
        confidence: 0.60,
        source: 'reflection',
      })
    }

    return updates
  }

  // TODO: LLM으로 교체 예정 — 트리거 조건이 너무 늦거나 빨랐는지 평가
  // LLM 버전에서는 틱 로그 전체를 보고 자유롭게 판단
  _evaluateTriggers(log, result) {
    const updates = {}
    const entries = log.entries
    const currentConfig = this.memory.strategy.getTriggerConfig()

    if (!result.survived) {
      // 사망 직전 10틱 동안 최대 HP 감소량 확인
      const tail = entries.slice(-10)
      const maxDrop = tail.reduce((max, e, i) => {
        if (i === 0) return max
        return Math.max(max, tail[i - 1].selfHp - e.selfHp)
      }, 0)

      // 트리거가 한 번도 안 발동될 만큼 작은 감소로 죽었으면 → 더 민감하게
      if (maxDrop > 0 && maxDrop < currentConfig.hp_drop_threshold) {
        updates.hp_drop_threshold = Math.max(2, currentConfig.hp_drop_threshold - 1)
      }
    }

    return updates
  }

  _log(msg) {
    console.log(`[System3] ${msg}`)
  }
}

function _maxKey(obj) {
  return Object.entries(obj).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

module.exports = StrategicReflector
