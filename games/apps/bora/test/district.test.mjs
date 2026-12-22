import test from 'node:test'
import assert from 'node:assert/strict'
import {createDistrict,stepDistrict,interactWith,dash,objective,clearCrystals} from '../src/game/district.mjs'

const south={x:0,z:1}
const distance=(p,e)=>Math.hypot(e.x-p.x,e.z-p.z)
function advance(g,p,frames,shoot=false) {
 for(let i=0;i<frames;i++)stepDistrict(g,p,1/60,south,shoot,shoot)
}
test('Rescue in a different order, break both locks and survive until boarding',()=>{
 const g=createDistrict(), [first,hungry,trapped]=g.cats
 const pier={x:0,z:-8.3}
 assert.equal(interactWith(g,pier),false)
 assert.equal(interactWith(g,hungry),false)
 assert.equal(interactWith(g,trapped),false)
 assert.equal(g.count,0)
 assert.ok(interactWith(g,g.fish))
 assert.ok(interactWith(g,hungry))
 assert.equal(interactWith(g,hungry),false)
 assert.equal(objective(g),first)
 assert.ok(interactWith(g,first))
 for(const c of g.crystals){
  const p={x:c.x,z:c.z-3}
  advance(g,p,60)
  advance(g,p,12,true)
  assert.equal(c.hp,1)
  advance(g,p,12,true)
  assert.equal(c.hp,0)
 }
 assert.ok(clearCrystals(g))
 assert.equal(objective(g),trapped)
 assert.ok(interactWith(g,trapped))
 assert.equal(g.count,3)
 assert.equal(objective(g),g.bell)
 assert.ok(interactWith(g,pier))
 assert.equal(g.progress,'defend')
 assert.equal(interactWith(g,pier),false)
 for(let i=0;i<902;i++){
  let [e]=[...g.enemies].sort((a,b)=>distance(pier,a)-distance(pier,b))
  let d=e?distance(pier,e):Infinity
  const aim=e?{x:(e.x-pier.x)/d,z:(e.z-pier.z)/d}:south
  stepDistrict(g,pier,1/60,aim,true,d<6.2)
  if(i===890)assert.equal(g.progress,'defend')
 }
 assert.ok(g.kills>3)
 assert.equal(g.progress,'escape')
 assert.equal(g.enemies.length+g.bullets.length,0)
 assert.ok(interactWith(g,pier))
 assert.equal(g.progress,'won')
 const result=g.points
 assert.equal(interactWith(g,pier),false)
 advance(g,pier,60)
 assert.equal(g.points,result)
})
test('Tram gives advance warning, only hits once, and can be dodged',()=>{
 for(const dodge of [false,true]){
  const g=createDistrict(),p={x:0,z:0}
  advance(g,p,300)
  assert.ok(g.tram.warning>0)
  assert.ok(g.events.some(e=>e.kind==='bell'))
  advance(g,p,246)
  assert.equal(g.hp,5)
  if(dodge)dash(g,p,0,1)
  advance(g,p,16)
  assert.equal(g.hp,dodge?5:4)
 }
})
test('Tram also sweeps shadows off the rails',()=>{
 const g=createDistrict(),p={x:0,z:7}
 g.t=9.4
 g.enemies.push({x:0,z:0,hp:2})
 advance(g,p,1)
 assert.equal(g.kills,1)
 assert.ok(g.points>=50)
})
test('Treats, tea and energy have limits and cooldowns',()=>{
 const g=createDistrict()
 g.hp=1
 for(let i=0;i<3;i++)advance(g,g.treats[i],2)
 assert.equal(g.hp,2)
 assert.equal(g.bag,3)
 assert.ok(interactWith(g,g.tea))
 assert.equal(g.hp,4)
 assert.equal(interactWith(g,g.tea),false)
 const p={x:1,z:2}
 advance(g,p,87,true)
 assert.ok(g.energy>=0&&g.energy<1)
 advance(g,p,100)
 assert.equal(g.energy,3)
})
test('Failure freezes gameplay, new game resets the session',()=>{
 const g=createDistrict(),p={x:1.92,z:-7.9}
 advance(g,p,3600)
 assert.equal(g.progress,'lost')
 assert.equal(g.hp,0)
 const t=g.t
 assert.equal(interactWith(g,g.fish),false)
 advance(g,p,87,true)
 assert.equal(g.t,t)
 const next=createDistrict()
 assert.equal(next.hp,5)
 assert.equal(next.t,0)
 assert.equal(next.count,0)
})
