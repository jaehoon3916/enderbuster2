const fs = require('fs')
const path = require('path')

const STRATEGY_FILE = path.join(__dirname, '../../data/strategy_memory.json')

// 트리거 조건의 기본값 — System 3 반성으로 점진적으로 업데이트됨
const DEFAULT_TRIGGER_CONFIG = {
  hp_drop_threshold: 5,  // 한 틱 사이 HP 감소가 이 값 이상이면 정책 갱신 트리거
}

class StrategyMemory {
  constructor(defaultRules = []) {
    const loaded = this._load()
    this._rules = loaded.rules
    this._triggerConfig = { ...DEFAULT_TRIGGER_CONFIG, ...loaded.triggerConfig }

    // Merge pre-built default rules (don't overwrite learned ones)
    for (const rule of defaultRules) {
      if (!this._rules.find(r => r.ruleId === rule.ruleId)) {
        this._rules.push(rule)
      }
    }
  }

  getTriggerConfig() {
    return { ...this._triggerConfig }
  }

  // System 3이 반성 후 호출 — 트리거 조건값을 학습된 값으로 업데이트
  updateTriggerConfig(updates) {
    Object.assign(this._triggerConfig, updates)
    this._persist()
  }

  // Find the best matching rule for current combat state
  match(state) {
    const matches = this._rules
      .filter(r => this._matches(r.condition, state))
      .sort((a, b) => b.confidence - a.confidence)

    return matches[0] ?? null
  }

  matchAll(state) {
    return this._rules
      .filter(r => this._matches(r.condition, state))
      .sort((a, b) => b.confidence - a.confidence)
  }

  // Update or insert a rule based on reflection output
  upsert(rule) {
    const existing = this._rules.find(r => r.ruleId === rule.ruleId)
    if (existing) {
      // Blend confidence toward new value
      existing.confidence = existing.confidence * 0.7 + rule.confidence * 0.3
      existing.recommendation = rule.recommendation
      existing.supportCount = (existing.supportCount ?? 1) + 1
    } else {
      this._rules.push({ ...rule, supportCount: 1 })
    }
    this._persist()
  }

  getConstraintsForState(state) {
    const matched = this.matchAll(state)
    if (matched.length === 0) return {}

    // Merge constraints from all matching rules (highest confidence wins on conflict)
    const merged = {
      forbiddenActions: [],
      increaseWeights: [],
      decreaseWeights: [],
      thresholdOverrides: {},
      primaryGoal: null,
    }

    for (const rule of matched) {
      const rec = rule.recommendation
      if (rec.forbiddenActions) merged.forbiddenActions.push(...rec.forbiddenActions)
      if (rec.increaseWeights) merged.increaseWeights.push(...rec.increaseWeights)
      if (rec.decreaseWeights) merged.decreaseWeights.push(...rec.decreaseWeights)
      if (rule.thresholdOverrides) Object.assign(merged.thresholdOverrides, rule.thresholdOverrides)
      if (rec.primaryGoal && !merged.primaryGoal) merged.primaryGoal = rec.primaryGoal
    }

    // De-duplicate
    merged.forbiddenActions = [...new Set(merged.forbiddenActions)]
    merged.increaseWeights = [...new Set(merged.increaseWeights)]
    merged.decreaseWeights = [...new Set(merged.decreaseWeights)]

    return merged
  }

  _matches(condition, state) {
    if (condition.enemyCountGte && state.combat.enemyCount < condition.enemyCountGte) return false
    if (condition.enemyCountEq && state.combat.enemyCount !== condition.enemyCountEq) return false
    if (condition.terrainType && state.terrain.type !== condition.terrainType) return false
    if (condition.corridorNearby !== undefined && state.terrain.corridorNearby !== condition.corridorNearby) return false
    if (condition.surrounded !== undefined && state.combat.surrounded !== condition.surrounded) return false
    if (condition.hasArcherEnemy && !state.enemies.some(e => e.type === 'archer')) return false
    if (condition.coverNearby !== undefined && state.terrain.coverNearby !== condition.coverNearby) return false
    if (condition.selfHpLte && state.self.hp > condition.selfHpLte) return false
    if (condition.enemyType && !state.enemies.every(e => e.type === condition.enemyType)) return false
    return true
  }

  _load() {
    try {
      fs.mkdirSync(path.dirname(STRATEGY_FILE), { recursive: true })
      const raw = JSON.parse(fs.readFileSync(STRATEGY_FILE, 'utf8'))
      // 구버전 파일(배열)도 호환
      if (Array.isArray(raw)) return { rules: raw, triggerConfig: {} }
      return { rules: raw.rules ?? [], triggerConfig: raw.triggerConfig ?? {} }
    } catch {
      return { rules: [], triggerConfig: {} }
    }
  }

  _persist() {
    fs.writeFileSync(STRATEGY_FILE, JSON.stringify(
      { rules: this._rules, triggerConfig: this._triggerConfig },
      null, 2
    ))
  }
}

module.exports = StrategyMemory
