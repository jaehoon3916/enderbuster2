// Skill Retriever — returns a relevant skill subset for the current state.
// MVP: keyword matching on state features.
// Future: embedding-based similarity search.

const { ALL_SKILLS } = require('../skills/index')

class SkillRetriever {
  constructor(skillLibrary = ALL_SKILLS) {
    this.library = skillLibrary
  }

  // Returns skill subset relevant to current combat state.
  // Called at combat start, on new enemy type, on policy failure, on terrain change.
  retrieve(state, strategicConstraints = {}) {
    const tags = this._tagsFromState(state)
    const forbidden = new Set(strategicConstraints.forbiddenActions ?? [])

    const scored = this.library.map(skill => {
      const relevance = this._relevance(skill, tags, forbidden)
      return { skill, relevance }
    })

    // Always include retreat and dodge (safety baseline)
    const baseline = new Set(['retreat', 'dodge_projectile'])

    return scored
      .filter(s => s.relevance > 0 || baseline.has(s.skill.name))
      .sort((a, b) => b.relevance - a.relevance)
      .map(s => s.skill)
  }

  _tagsFromState(state) {
    const tags = new Set()

    // Terrain tags
    if (state.terrain.type === 'open_field') tags.add('open_field')
    if (state.terrain.corridorNearby) tags.add('corridor')
    if (state.terrain.coverNearby) tags.add('cover')

    // Enemy composition tags
    if (state.enemies.some(e => e.type === 'archer')) tags.add('archer')
    if (state.enemies.some(e => e.type === 'melee')) tags.add('melee')
    if (state.combat.enemyCount >= 3) tags.add('group')
    if (state.combat.surrounded) tags.add('surrounded')
    if (state.enemies.some(e => e.hpEstimate <= 6)) tags.add('low_hp_enemy')

    // Self state tags
    if (state.self.hp <= 10) tags.add('low_self_hp')
    if (state.self.hasShield) tags.add('has_shield')
    if (state.combat.projectileIncoming) tags.add('projectile')

    return tags
  }

  _relevance(skill, tags, forbidden) {
    // Skill tag map (what situations is each skill useful in)
    const SKILL_TAGS = {
      strafe_attack: ['melee', 'open_field'],
      retreat: ['surrounded', 'low_self_hp', 'group'],
      shield_approach: ['archer', 'has_shield'],
      move_to_corridor: ['corridor', 'group', 'surrounded'],
      focus_low_hp: ['low_hp_enemy', 'melee'],
      dodge_projectile: ['projectile', 'archer'],
      use_potion_safely: ['low_self_hp', 'cover'],
    }

    const skillTags = SKILL_TAGS[skill.name] ?? []
    const matchCount = skillTags.filter(t => tags.has(t)).length
    return matchCount / (skillTags.length || 1)
  }
}

module.exports = SkillRetriever
