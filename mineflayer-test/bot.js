const mineflayer = require('mineflayer')
const CombatModule = require('./combat/index')

const bot = mineflayer.createBot({
  host: 'localhost',
  port: 58476,
  username: 'Bot',
  auth: 'offline'
})

// Optional: load pathfinder for better movement in combat skills
// const { pathfinder, Movements } = require('mineflayer-pathfinder')
// bot.loadPlugin(pathfinder)

const combat = new CombatModule(bot, {
  // system2: { useLLM: false }  // set useLLM: true + llmClient when ready
})

bot.on('spawn', () => {
  console.log('봇 접속됨')
  bot.chat('hi')

  // Attach combat module — starts passive enemy detection
  combat.attach()
})

bot.on('chat', (username, message) => {
  if (username === bot.username) return

  if (message === '안녕') {
    bot.chat('안녕')
  }

  if (message === '뭐해') {
    const status = combat.isActive() ? '전투 중' : '가만히 있음'
    bot.chat(status)
  }

  // Manual combat control for testing
  if (message === '전투시작') {
    combat.startCombat({ combatObjective: 'survive_and_resume_task', riskTolerance: 'low' })
      .then(() => bot.chat('전투 모듈 활성화'))
  }

  if (message === '전투끝') {
    combat.stopCombat().then(result => {
      if (result) bot.chat(`전투 종료: ${result.outcome}, 처치=${result.kills}, 피해=${result.damageTaken}`)
    })
  }
})

// General Agent placeholder — listens for combat result and resumes task
combat.waitForResult().then(result => {
  console.log('[GeneralAgent] combat result received:', result)
  if (result.survived) {
    console.log('[GeneralAgent] resuming main task...')
    // TODO: resume exploration / mining / crafting task here
  } else {
    console.log('[GeneralAgent] bot died — respawn handler needed')
  }
})