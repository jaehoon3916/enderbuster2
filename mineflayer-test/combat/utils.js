// Shared utilities for combat module

function sleep(ms, signal) {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, ms)
    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        resolve()
      })
    }
  })
}

// Score clamp to [0, 1]
function clamp(v, min = 0, max = 1) {
  return Math.max(min, Math.min(max, v))
}

// Get perpendicular direction vector (2D, xz plane)
function perpendicular(dx, dz) {
  const len = Math.sqrt(dx * dx + dz * dz) || 1
  return { x: -dz / len, z: dx / len }
}

module.exports = { sleep, clamp, perpendicular }
