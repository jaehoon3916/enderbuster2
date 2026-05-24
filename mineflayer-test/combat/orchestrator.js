// 전투 오케스트레이터 — 상태 머신 + 모듈 간 조율 담당.
// 역할 (단일 파일 설계에서 분리됨):
//   - 전투 상태 머신 (대기 → 활성화 중 → 전투 중 → 비활성화 중)
//   - System 2 정책 갱신 트리거 (매 틱이 아닌 이벤트 기반)
//   - System 3 트리거 (전투 종료 후에만 실행)
//   - 메모리 틱 기록
// 안전성 검증은 validator.js에서 별도로 처리함.

const CombatPerception = require('./perception/index')
const ReactiveExecutor = require('./system1')
const TacticalPolicyGenerator = require('./system2')
const StrategicReflector = require('./system3')
const CombatMemory = require('./memory/index')
const SkillRetriever = require('./retriever/index')
const PolicyValidator = require('./validator')

const STATE = { IDLE: 'idle', ACTIVATING: 'activating', FIGHTING: 'fighting', DEACTIVATING: 'deactivating' }

// 전투 중 System 2 정책 재생성을 유발하는 이벤트 목록
const POLICY_REFRESH_EVENTS = [
  'enemy_count_changed',        // 적 수 변화
  'new_archer_detected',        // 새로운 궁수 등장
  'hp_dropped_significantly',   // HP 급락
  'current_skill_failed_repeatedly', // 현재 스킬 반복 실패
  'terrain_changed',            // 지형 변화
]

class CombatOrchestrator {
  constructor(bot, options = {}) {
    this.bot = bot
    this._state = STATE.IDLE      // 초기 상태는 대기
    this._missionContext = null   // activate() 호출 시 주입되는 임무 컨텍스트
    this._episodeId = null        // 전투 에피소드 고유 ID (메모리 키로 사용)
    this._startHp = null          // 전투 시작 시 HP (데미지 계산용)
    this._kills = 0
    this._skillFailCount = {}     // 스킬별 연속 실패 횟수 추적

    // System 2 변경 감지를 위한 이전 틱 스냅샷
    this._lastEnemyCount = 0
    this._lastHp = 20
    this._lastTerrain = null

    this.memory = new CombatMemory()
    this.blackboard = null   // 전투마다 새로 생성 (에피소드 간 오염 방지)
    this.perception = null
    this.system1 = null
    this.system2 = new TacticalPolicyGenerator(options.system2 ?? {})
    this.system3 = new StrategicReflector(this.memory)
    this.retriever = new SkillRetriever()
    this.validator = new PolicyValidator()

    // System 3 반성으로 학습되는 트리거 조건값 — 전투마다 메모리에서 로드
    this._triggers = this.memory.strategy.getTriggerConfig()

    this._tickHandler = null  // physicsTick 리스너 참조 (해제 시 필요)
  }

  // ─── 외부 공개 API ──────────────────────────────────────────────────────────

  /**
   * 전투를 시작한다.
   * @param {object} missionContext - 상위 에이전트가 넘겨주는 임무 정보
   *   예) { targetType: 'zombie', objective: 'clear_dungeon' }
   *
   * 실행 순서:
   *   1. Blackboard·Perception 초기화
   *   2. System 3으로부터 전략적 제약 조건 수신
   *   3. 스킬 검색 (Retriever)
   *   4. System 2로 초기 전술 정책 생성 → Validator 검증
   *   5. System 1 반응형 실행기 시작 (매 physicsTick)
   *   6. 메모리 에피소드 시작
   */
  async activate(missionContext) {
    if (this._state !== STATE.IDLE) return
    this._state = STATE.ACTIVATING
    this._missionContext = missionContext
    this._episodeId = `fight_${Date.now()}`
    this._kills = 0
    this._skillFailCount = {}

    const Blackboard = require('./blackboard')
    this.blackboard = new Blackboard()
    this.perception = new CombatPerception(this.bot, this.blackboard)
    this.perception.refreshTerrain()

    // 초기 지각 스냅샷 수집
    this.perception.update()
    const state = this.blackboard.snapshot()

    // 과거 학습 기억 + 하드코딩 규칙에서 전략적 제약 조건 추출
    const constraints = this.system3.getConstraintsForState(state)

    // 현재 상황에 맞는 스킬 목록 검색
    const skills = this.retriever.retrieve(state, constraints)
    this._currentSkills = skills

    // 초기 전술 정책 생성 및 검증 (실패 시 기본 안전 정책으로 폴백)
    const rawPolicy = await this.system2.generate(state, skills, constraints)
    const { ok, policy } = this.validator.validate(rawPolicy, state, skills)
    this.blackboard.state.combat.currentPolicy = ok ? policy : _defaultPolicy()
    this.blackboard.state.combat.active = true

    // System 1 반응형 실행기 시작 — 매 physicsTick마다 동작
    this.system1 = new ReactiveExecutor(this.bot, this.blackboard, this.perception, skills)
    this.system1.start()

    // 메모리 에피소드 시작 (틱 궤적 기록)
    this.memory.startEpisode(this._episodeId)
    this._startHp = this.bot.health
    this._startTickMonitoring()

    this._state = STATE.FIGHTING
    console.log(`[Orchestrator] combat activated — episode=${this._episodeId}`)
  }

  /**
   * 전투를 종료한다.
   * System 1 중지 → 메모리 마무리 → System 3 반성(비동기) 순으로 실행.
   * System 3 반성은 await하지 않아 상위 에이전트 흐름을 막지 않는다.
   * @returns {object} 전투 결과 (outcome, kills, damageTaken 등)
   */
  async deactivate() {
    if (this._state !== STATE.FIGHTING) return
    this._state = STATE.DEACTIVATING

    this.system1.stop()
    this._stopTickMonitoring()
    this.blackboard.state.combat.active = false

    const result = this._buildResult()

    // 에피소드 메모리 저장
    const log = this.memory.finishEpisode(null)

    // System 3 반성은 비동기 실행 — 상위 에이전트 재개를 막지 않음
    // 반성 완료 후 트리거 조건값을 갱신된 메모리에서 다시 로드
    if (log) {
      this.system3.reflect(log, result, this._missionContext)
        .then(() => { this._triggers = this.memory.strategy.getTriggerConfig() })
        .catch(console.error)
    }

    this.perception.destroy()
    this.perception = null
    this.system1 = null

    this._state = STATE.IDLE
    console.log(`[Orchestrator] combat deactivated — result=${result.outcome}`)
    return result
  }

  isActive() {
    return this._state === STATE.FIGHTING
  }

  // 상위 에이전트가 킬 이벤트 발생 시 호출 — 적 수 변화로 정책 갱신 유발
  onKill(entity) {
    if (this._state !== STATE.FIGHTING) return
    this._kills++
    this._triggerPolicyRefresh('enemy_count_changed')
  }

  // ─── 틱 모니터링 ───────────────────────────────────────────────────────────

  _startTickMonitoring() {
    this._tickHandler = () => this._monitorTick()
    this.bot.on('physicsTick', this._tickHandler)
  }

  _stopTickMonitoring() {
    if (this._tickHandler) {
      // 참조를 저장해 뒀다가 정확히 제거 — removeAllListeners는 다른 모듈 리스너까지 날릴 수 있음
      this.bot.removeListener('physicsTick', this._tickHandler)
      this._tickHandler = null
    }
  }

  _monitorTick() {
    if (this._state !== STATE.FIGHTING) return
    const state = this.blackboard.state

    // 틱 궤적 기록 (후속 System 3 반성에서 사용)
    this.memory.recordTick(state)

    // System 2 갱신 트리거 조건 감지
    this._detectRefreshTriggers(state)

    // 다음 틱 비교를 위한 스냅샷 갱신
    this._lastEnemyCount = state.combat.enemyCount
    this._lastHp = state.self.hp
    this._lastTerrain = state.terrain.type
  }

  _detectRefreshTriggers(state) {
    if (state.combat.policyUpdating) return // 이미 갱신 중이면 중복 트리거 방지

    if (state.combat.enemyCount !== this._lastEnemyCount) {
      this._triggerPolicyRefresh('enemy_count_changed')
      return
    }

    // HP 급락 감지 — threshold는 System 3 반성으로 학습된 값 사용
    if (this._lastHp - state.self.hp >= this._triggers.hp_drop_threshold) {
      this._triggerPolicyRefresh('hp_dropped_significantly')
      return
    }

    if (state.terrain.type !== this._lastTerrain && this._lastTerrain !== null) {
      this._triggerPolicyRefresh('terrain_changed')
      return
    }

    // 이번 틱에 처음으로 궁수가 등장했는지 확인
    const hadArcher = this._lastArcherPresent ?? false
    const hasArcher = state.enemies.some(e => e.type === 'archer')
    this._lastArcherPresent = hasArcher
    if (hasArcher && !hadArcher) {
      this._triggerPolicyRefresh('new_archer_detected')
    }
  }

  /**
   * System 2 정책을 비동기로 재생성한다.
   * 갱신이 완료될 때까지 System 1은 기존 정책으로 계속 동작한다.
   * Blackboard에 원자적으로 교체하므로 System 1이 중간 상태를 볼 위험이 없다.
   */
  async _triggerPolicyRefresh(reason) {
    if (this.blackboard.state.combat.policyUpdating) return

    this.blackboard.state.combat.policyUpdating = true
    this.blackboard.state.combat.policyUpdateReason = reason
    console.log(`[Orchestrator] triggering policy refresh: ${reason}`)

    try {
      const state = this.blackboard.snapshot()
      const constraints = this.system3.getConstraintsForState(state)
      const skills = this.retriever.retrieve(state, constraints)
      this._currentSkills = skills

      // 같은 지형에서의 최근 3개 에피소드를 컨텍스트로 제공
      const recentMemory = this.memory.episodes.getRecent(3, {
        terrainType: state.terrain.type,
      })

      const rawPolicy = await this.system2.generate(state, skills, constraints, recentMemory)
      const { ok, policy } = this.validator.validate(rawPolicy, state, skills)

      if (ok) {
        // 원자적 교체 — System 1이 다음 틱에 새 정책을 자연스럽게 수령
        this.blackboard.state.combat.currentPolicy = policy
        this.system1.updateSkillSet(skills)
        console.log(`[Orchestrator] policy updated: ${policy.name}`)
      } else {
        console.warn(`[Orchestrator] policy validation failed, keeping old policy`)
      }
    } catch (err) {
      console.error(`[Orchestrator] policy refresh failed:`, err.message)
    } finally {
      this.blackboard.state.combat.policyUpdating = false
      this.blackboard.state.combat.policyUpdateReason = null
    }
  }

  // 전투 결과 객체 생성 — deactivate() 반환값 및 System 3 반성 입력으로 사용
  _buildResult() {
    const state = this.blackboard?.state
    const currentHp = state?.self.hp ?? this._startHp
    const survived = currentHp > 0 && state?.combat.enemyCount === 0

    return {
      outcome: survived ? 'survived' : 'died',
      survived,
      kills: this._kills,
      damageTaken: this._startHp - currentHp,
      episodeId: this._episodeId,
      resumeRecommendation: {
        canResumeMainGoal: survived,
        // HP 10 미만이면 회복 우선, 아니면 바로 임무 복귀
        suggestedNextAction: currentHp < 10 ? 'heal_before_continuing' : 'resume_main_task',
      },
    }
  }
}

// Validator가 정책을 거부했을 때 사용하는 폴백 정책.
// 생존 최우선, 공격 최소화 — LLM 응답 오류 시에도 봇이 안전하게 동작하도록 보장.
function _defaultPolicy() {
  return {
    name: 'default_safe',
    primaryGoal: 'survive',
    targetPriority: {},
    tacticWeights: { retreat: 0.8, dodge_projectile: 0.9, strafe_attack: 0.3 },
    thresholds: { retreat_hp: 8, panic_hp: 4, potion_hp: 10 },
    forbiddenActions: [],
    generatedBy: 'fallback',
  }
}

module.exports = CombatOrchestrator
