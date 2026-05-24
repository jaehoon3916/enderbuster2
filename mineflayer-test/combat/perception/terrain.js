// Block-scanning terrain classifier.
// Runs on-demand (not every tick) — called by orchestrator on significant position change.

const SCAN_RADIUS = 8
const CORRIDOR_CHECK_DEPTH = 6
const CORRIDOR_WALL_OFFSET = 2

function classifyTerrain(bot) {
  const pos = bot.entity.position.floored()
  return {
    type: _detectType(bot, pos),
    corridorNearby: _detectCorridor(bot, pos),
    coverNearby: _detectCover(bot, pos),
    highGroundNearby: _detectHighGround(bot, pos),
  }
}

function _detectType(bot, pos) {
  let airCount = 0
  let total = 0
  for (let dx = -SCAN_RADIUS; dx <= SCAN_RADIUS; dx += 2) {
    for (let dz = -SCAN_RADIUS; dz <= SCAN_RADIUS; dz += 2) {
      const block = bot.blockAt(pos.offset(dx, 0, dz))
      total++
      if (!block || block.name === 'air') airCount++
    }
  }
  const ratio = airCount / total
  if (ratio > 0.78) return 'open_field'
  if (ratio > 0.50) return 'semi_open'
  return 'enclosed'
}

function _detectCorridor(bot, pos) {
  // A corridor is a passage with solid walls on both perpendicular sides
  const axes = [
    { fwd: [1, 0], perp: [0, 1] },
    { fwd: [0, 1], perp: [1, 0] },
  ]

  for (const { fwd, perp } of axes) {
    let passLen = 0
    let wallCount = 0

    for (let i = 1; i <= CORRIDOR_CHECK_DEPTH; i++) {
      const ahead = bot.blockAt(
        pos.offset(fwd[0] * i, 0, fwd[1] * i)
      )
      if (!ahead || ahead.name !== 'air') break
      passLen++

      const left = bot.blockAt(
        pos.offset(fwd[0] * i + perp[0] * CORRIDOR_WALL_OFFSET, 0, fwd[1] * i + perp[1] * CORRIDOR_WALL_OFFSET)
      )
      const right = bot.blockAt(
        pos.offset(fwd[0] * i - perp[0] * CORRIDOR_WALL_OFFSET, 0, fwd[1] * i - perp[1] * CORRIDOR_WALL_OFFSET)
      )

      const leftSolid = left && left.name !== 'air'
      const rightSolid = right && right.name !== 'air'
      if (leftSolid || rightSolid) wallCount++
    }

    if (passLen >= 3 && wallCount >= 2) return true
  }
  return false
}

function _detectCover(bot, pos) {
  // Solid block at body height (y+1) within 4 blocks
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      if (dx === 0 && dz === 0) continue
      const block = bot.blockAt(pos.offset(dx, 1, dz))
      if (block && block.name !== 'air') return true
    }
  }
  return false
}

function _detectHighGround(bot, pos) {
  for (let dx = -SCAN_RADIUS; dx <= SCAN_RADIUS; dx += 2) {
    for (let dz = -SCAN_RADIUS; dz <= SCAN_RADIUS; dz += 2) {
      for (let dy = 3; dy <= 6; dy++) {
        const block = bot.blockAt(pos.offset(dx, dy, dz))
        if (block && block.name !== 'air') {
          const top = bot.blockAt(pos.offset(dx, dy + 1, dz))
          if (!top || top.name === 'air') return true
        }
      }
    }
  }
  return false
}

module.exports = { classifyTerrain }
