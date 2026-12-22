// Expand each solid by the player's footprint once. Reuse the same world-space
// edges for clamping and contact tests, including at exact corner positions.
export function obstacleBounds(x, z, width, depth) {
  const dx = width / 2 + 0.32
  const dz = depth / 2 + 0.29
  return {
    min: { x: x - dx, z: z - dz },
    max: { x: x + dx, z: z + dz }
  }
}

function moveAxis(pos, velocity, dt, obstacles, axis, cross, low, high) {
  const step = velocity[axis] * dt
  if (step === 0) return

  const from = pos[axis]
  const wanted = from + step
  let to = Math.max(low, Math.min(high, wanted))
  for (const {min, max} of obstacles) {
    if (pos[cross] <= min[cross] || pos[cross] >= max[cross]) continue

    // Stop only at a face crossed by this move. A parallel move can slide.
    if (step > 0 && from <= min[axis] && to > min[axis]) to = min[axis]
    if (step < 0 && from >= max[axis] && to < max[axis]) to = max[axis]
  }
  if (to !== wanted) velocity[axis] = 0
  pos[axis] = to
}

const depot = {left:-10.65, right:10.65, back:-3.85, front:6.46}
export function movePlayer(pos, velocity, dt, obstacles, area = depot) {
  moveAxis(pos, velocity, dt, obstacles, 'x', 'z', area.left, area.right)
  moveAxis(pos, velocity, dt, obstacles, 'z', 'x', area.back, area.front)
}
