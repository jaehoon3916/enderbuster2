// System 2: Tactical Policy Generator
// MVP: rule-based utility scoring.
// LLM hook: replace _generateWithLLM() when ready.
//
// Key contract: this runs ASYNC. System 1 continues with old policy
// while this function is awaiting. The caller (orchestrator) sets
// blackboard.combat.policyUpdating = true during the call.

class TacticalPolicyGenerator {
  constructor({ useLLM = false, llmClient = null } = {}) {
    this.useLLM = useLLM
    this.llmClient = llmClient
  }

  // Returns a validated policy object or throws on failure
  async generate(combatState, retrievedSkills, strategicConstraints, recentMemory = []) {
    if (this.useLLM && this.llmClient) {
      return this._generateWithLLM(combatState, retrievedSkills, strategicConstraints, recentMemory)
    }
    return this._generateRuleBased(combatState, retrievedSkills, strategicConstraints)
  }

  // ─── Rule-based MVP ────────────────────────────────────────────────────────

  _generateRuleBased(state, retrievedSkills, constraints) {
    const { self, enemies, terrain, combat } = state
    const skillNames = new Set(retrievedSkills.map(s => s.name))

    const weights = {}
    const thresholds = {
      retreat_hp: constraints.retreat_hp ?? 8,
      panic_hp: constraints.panic_hp ?? 4,
      potion_hp: constraints.potion_hp ?? 10,
    }
    const forbidden = [...(constraints.forbiddenActions ?? [])]
    const targetPriority = this._computeTargetPriority(state)

    // ── Retreat ──
    weights.retreat = 0.3
    if (self.hp <= thresholds.retreat_hp) weights.retreat += 0.4
    if (combat.surrounded) weights.retreat += 0.3
    if (combat.projectileIncoming && self.hp < 12) weights.retreat += 0.15

    // ── Dodge projectile ──
    weights.dodge_projectile = combat.projectileIncoming ? 0.85 : 0.0

    // ── Shield approach ──
    weights.shield_approach = 0.2
    if (self.hasShield && enemies.some(e => e.type === 'archer')) {
      weights.shield_approach += 0.5
    }

    // ── Move to corridor ──
    weights.move_to_corridor = 0.1
    if (terrain.corridorNearby && combat.enemyCount >= 3) {
      weights.move_to_corridor += 0.6
    }
    if (combat.surrounded) weights.move_to_corridor += 0.2

    // ── Strafe attack ──
    weights.strafe_attack = 0.4
    if (combat.surrounded) weights.strafe_attack -= 0.25
    if (terrain.type === 'open_field' && combat.enemyCount === 1) {
      weights.strafe_attack += 0.2
    }

    // ── Focus low HP ──
    weights.focus_low_hp = 0.2
    if (enemies.some(e => e.hpEstimate <= 6) && combat.enemyCount >= 2) {
      weights.focus_low_hp += 0.4
    }
    // Forbidden: chasing into open field
    if (terrain.type === 'open_field' && constraints.forbiddenActions?.includes('chase_low_hp_enemy_into_open_field')) {
      weights.focus_low_hp -= 0.3
    }

    // ── Potion ──
    weights.use_potion_safely = self.hp <= thresholds.potion_hp ? 0.65 : 0.0

    // Keep only weights for skills in retrieved set
    for (const key of Object.keys(weights)) {
      if (!skillNames.has(key)) delete weights[key]
    }

    // Apply strategic constraint weight adjustments
    if (constraints.increaseWeights) {
      for (const name of constraints.increaseWeights) {
        if (weights[name] !== undefined) weights[name] = Math.min(1, weights[name] + 0.15)
      }
    }
    if (constraints.decreaseWeights) {
      for (const name of constraints.decreaseWeights) {
        if (weights[name] !== undefined) weights[name] = Math.max(0, weights[name] - 0.15)
      }
    }

    const policyName = this._decidePolicyName(state, weights)

    return {
      name: policyName,
      primaryGoal: constraints.primaryGoal ?? 'survive_and_resume_task',
      targetPriority,
      tacticWeights: weights,
      thresholds,
      forbiddenActions: forbidden,
      generatedAt: Date.now(),
      generatedBy: 'rule_based',
    }
  }

  _computeTargetPriority(state) {
    const priority = {}
    for (const e of state.enemies) {
      let score = 0.3
      if (e.type === 'archer') score += 0.4
      if (e.hpEstimate <= 6) score += 0.25
      if (e.distance < 3) score += 0.1
      priority[e.id] = Math.min(1, score)
    }
    return priority
  }

  _decidePolicyName(state, weights) {
    const top = Object.entries(weights).sort((a, b) => b[1] - a[1])[0]
    if (!top) return 'default'
    const map = {
      retreat: 'defensive_retreat',
      move_to_corridor: 'corridor_split',
      shield_approach: 'shield_push',
      strafe_attack: 'strafe_kite',
      focus_low_hp: 'focus_burst',
      dodge_projectile: 'dodge_and_close',
    }
    return map[top[0]] ?? top[0]
  }

  // ─── LLM 연결 포인트 ───────────────────────────────────────────────────────
  //
  // 모델 붙이는 법:
  //   const HFClient = require('./llm/hfClient')
  //   const system2 = new TacticalPolicyGenerator({
  //     useLLM: true,
  //     llmClient: new HFClient({ apiKey: process.env.HF_API_KEY }),
  //   })
  //
  // llmClient는 hfClient.js의 HFClient를 그대로 넘기면 됨.
  // 반환 JSON은 _generateRuleBased()와 동일한 스키마여야 함.

  async _generateWithLLM(state, retrievedSkills, constraints, recentMemory) {
    try {
      const messages = _buildPolicyPrompt(state, retrievedSkills, constraints, recentMemory)
      const raw = await this.llmClient.chat(messages)  // hfClient.chat() 인터페이스
      return JSON.parse(raw)
    } catch (err) {
      console.warn('[System2] LLM 실패, 규칙 기반으로 폴백:', err.message)
      return this._generateRuleBased(state, retrievedSkills, constraints)
    }
  }
}

// LLM에 넘길 메시지 배열 생성.
// 모델 교체 시 여기 system 프롬프트만 수정하면 됨.
function _buildPolicyPrompt(state, skills, constraints, memory) {
  const context = {
    self: state.self,
    enemies: state.enemies,
    terrain: state.terrain,
    combat: state.combat,
    availableSkills: skills.map(s => s.name),
    constraints,
    recentEpisodes: memory,
  }

  return [
    {
      role: 'system',
      content: `너는 Minecraft 전투 전술을 결정하는 AI야.
주어진 전투 상황을 분석해서 아래 JSON 스키마를 반드시 지켜서 응답해.
다른 텍스트 없이 JSON만 출력해.

스키마:
{
  "name": string,           // 정책 이름 (예: defensive_retreat)
  "primaryGoal": string,    // 주 목표 (예: survive_and_resume_task)
  "targetPriority": object, // { enemyId: 0.0~1.0 }
  "tacticWeights": object,  // { skillName: 0.0~1.0 }
  "thresholds": {
    "retreat_hp": number,
    "panic_hp": number,
    "potion_hp": number
  },
  "forbiddenActions": string[]
}`,
    },
    {
      role: 'user',
      content: JSON.stringify(context),
    },
  ]
}

module.exports = TacticalPolicyGenerator
