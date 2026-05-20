// System 1: Reactive Code-as-Policy Executor
// Runs every physics tick. Selects and executes the best skill
// based on current state and active policy.
// During System 2 policy updates (policyUpdating=true), continues with old policy.

class ReactiveExecutor {
  constructor(bot, blackboard, perception, skillSet) {
    this.bot = bot
    this.blackboard = blackboard
    this.perception = perception
    this.skillSet = skillSet // array of skill objects from retriever

    this._active = false
    this._tickCount = 0
    this._currentSkill = null         // { skill, abortController, startTick }
    this._tickHandler = null
  }

  start() {
    if (this._active) return
    this._active = true
    this._tickHandler = () => this._onTick()
    this.bot.on('physicsTick', this._tickHandler)
  }

  stop() {
    this._active = false
    if (this._tickHandler) {
      this.bot.removeListener('physicsTick', this._tickHandler)
      this._tickHandler = null
    }
    this._abortCurrentSkill()
  }

  updateSkillSet(skills) {
    this.skillSet = skills
  }

  _onTick() {
    this._tickCount++
    this.blackboard.state.combat.tickCount = this._tickCount

    // 1. Update perception (enemies, self, terrain if moved)
    this.perception.update()

    const state = this.blackboard.state
    const policy = state.combat.currentPolicy

    // Safety: force retreat if panic HP regardless of policy
    if (state.self.hp <= 4 && (!policy || policy.name !== 'retreat')) {
      this._switchToEmergencyRetreat()
      return
    }

    // 2. Check current skill for interrupt or timeout
    if (this._currentSkill) {
      const { skill, startTick } = this._currentSkill
      const elapsed = this._tickCount - startTick
      const shouldInterrupt = skill.interrupt(state, policy ?? {})
      const timedOut = elapsed >= (skill.timeoutTicks ?? 30)
      const succeeded = skill.success(state, policy ?? {})

      if (shouldInterrupt || timedOut || succeeded) {
        this._abortCurrentSkill()
        this._log(`skill ended: ${skill.name} (interrupt=${shouldInterrupt} timeout=${timedOut} success=${succeeded})`)
      } else {
        // Still running — do nothing, let the skill's async loop handle it
        return
      }
    }

    // 3. No skill running — score and select the best one
    if (!policy) return // no policy yet

    const candidates = this.skillSet
      .filter(s => s.precondition(state, policy))
      .map(s => ({ skill: s, score: s.score(state, policy) }))
      .filter(c => c.score > 0)
      .sort((a, b) => b.score - a.score)

    if (candidates.length === 0) return

    const best = candidates[0].skill
    this._launchSkill(best, policy)
  }

  _launchSkill(skill, policy) {
    const abortController = new AbortController()
    const startTick = this._tickCount

    this._currentSkill = { skill, abortController, startTick }
    this.blackboard.state.combat.currentSkill = skill.name

    this._log(`launching skill: ${skill.name}`)

    skill.run(this.bot, this.blackboard, policy, abortController.signal)
      .then(result => {
        if (this._currentSkill?.skill === skill) {
          this._currentSkill = null
          this.blackboard.state.combat.currentSkill = null
        }
      })
      .catch(err => {
        this._log(`skill error: ${skill.name} — ${err.message}`)
        if (this._currentSkill?.skill === skill) {
          this._currentSkill = null
          this.blackboard.state.combat.currentSkill = null
        }
      })
  }

  _abortCurrentSkill() {
    if (this._currentSkill) {
      this._currentSkill.abortController.abort()
      this._currentSkill = null
      this.blackboard.state.combat.currentSkill = null
    }
    // Clean up movement states
    for (const ctrl of ['forward', 'back', 'left', 'right', 'sprint', 'jump']) {
      try { this.bot.setControlState(ctrl, false) } catch {}
    }
  }

  _switchToEmergencyRetreat() {
    const { SKILL_MAP } = require('./skills/index')
    const retreat = SKILL_MAP['retreat']
    if (!retreat || this._currentSkill?.skill?.name === 'retreat') return

    this._abortCurrentSkill()
    this._log('EMERGENCY RETREAT — hp critical')

    const emergencyPolicy = {
      tacticWeights: { retreat: 1.0 },
      thresholds: { retreat_hp: 20, panic_hp: 4 },
      forbiddenActions: [],
    }
    this._launchSkill(retreat, emergencyPolicy)
  }

  _log(msg) {
    console.log(`[System1] tick=${this._tickCount} ${msg}`)
  }
}

module.exports = ReactiveExecutor
