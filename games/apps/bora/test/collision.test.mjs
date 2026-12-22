import test from 'node:test'
import assert from 'node:assert/strict'
import {movePlayer,obstacleBounds} from '../src/game/collision.mjs'

const vendor = obstacleBounds(-6.06, -4.28, 1.35, 1.02)
const crate = obstacleBounds(0, 0, 1.27, 1.07)

test('holding forward at the vending machine does not eject the player sideways', () => {
  for (const x of [-6.2, -6.06, -5.99, vendor.min.x+1e-6, vendor.max.x-1e-6]) {
    for (const fps of [20, 30, 60, 120, 144]) {
      for (const speed of [1.08, 2.02, 4.32]) {
        const p = {x, z:-3.46}
        for (let i=0; i<fps*3; ++i) {
          movePlayer(p, {x:0, z:-speed}, 1/fps, [vendor])
          assert.equal(p.x, x)
          assert.ok(p.z >= vendor.max.z)
        }
        assert.equal(p.z, vendor.max.z)
      }
    }
  }
})

test('diagonal movement against the front face keeps only the lateral component', () => {
  for (const direction of [-1, 1]) {
    const p = {x:-6.06, z:vendor.max.z}
    const v = {x:direction*2, z:-2}
    movePlayer(p, v, 0.05, [vendor])
    assert.deepEqual(p, {x:-6.06+direction*.1, z:vendor.max.z})
    assert.deepEqual(v, {x:direction*2, z:0})
    movePlayer(p, {x:0,z:2}, 0.05, [vendor])
    assert.equal(p.z, vendor.max.z+.1)
  }
})

test('sweeps from each side stop at the nearest face, even with a long step', () => {
  for (const axis of ['x','z']) for (const sign of [-1,1]) {
    const p = {x:0,z:0}, v = {x:0,z:0}
    p[axis]=-sign*3
    v[axis]=sign*6
    movePlayer(p,v,1,[crate])
    assert.equal(p[axis],sign>0?crate.min[axis]:crate.max[axis])
    assert.equal(v[axis],0)
  }
})

test('sliding past a corner and walking across adjacent faces do not snag', () => {
  const other=obstacleBounds(1.27,0,1.27,1.07)
  const p={x:0,z:crate.max.z}
  for(let i=0;i<21;i++){
    movePlayer(p,{x:2,z:-1},.05,[crate,other])
    assert.equal(p.z,crate.max.z)
  }
  assert.ok(p.x>2.09)
  movePlayer(p,{x:4,z:-1},.05,[crate,other])
  assert.ok(p.x>other.max.x)
  assert.ok(p.z<crate.max.z)
})
