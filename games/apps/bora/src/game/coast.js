import * as T from 'three'
import {clearCrystals,objective} from './district.mjs'
import {obstacleBounds} from './collision.mjs'

export function buildCoast(tex,root,halo,shade){
 const blocks=[],faders=[],sway=[],floaters=[],markers=[],enemies=[],ships=[],waves=[]
 const cube=new T.BoxGeometry(),plane=new T.PlaneGeometry(),flat=new T.PlaneGeometry().rotateX(-Math.PI/2)
 const {sin,cos,PI}=Math,vec=(...x)=>new T.Vector3(...x)
 let seed=174
 const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
 function mat(c,lit=false){
  if(c.isMaterial)return c
  let options=tex[c]?{map:tex[c],alphaTest:.45}:{color:c}
  return lit?new T.MeshLambertMaterial(options):new T.MeshBasicMaterial(options)
 }
 function add(o,x,y,z){o.position.set(x,y,z);root.add(o);return o}
 function mesh(geo,c,x,y,z,w,h,d,lit){
  const o=add(new T.Mesh(geo,mat(c,lit)),x,y,z)
  o.scale.set(w,h,d);o.receiveShadow=!!lit;return o
 }
 const face=(c,x,y,z,w,h,lit=false)=>mesh(plane,c,x,y,z,w,h,1,lit)
 const deck=(c,x,z,w,d,y=.01,lit=true)=>mesh(flat,c,x,y,z,w,1,d,lit)
 const box=(c,x,y,z,w,h,d,lit=true)=>mesh(cube,c,x,y,z,w,h,d,lit)
 function glow(x,y,z,w,h,color,a=.45){
  const s=add(new T.Sprite(new T.SpriteMaterial({map:halo,color,opacity:a*.36,transparent:true,depthWrite:false,blending:T.AdditiveBlending})),x,y,z)
  s.scale.set(w*.77,h*.77,1);s.renderOrder=4;return s
 }
 function pool(x,z,w,d,color,a=.7,shadow=false){
  let o=deck(new T.MeshBasicMaterial({map:shade,color,transparent:true,opacity:a,depthWrite:false,blending:shadow?T.NormalBlending:T.AdditiveBlending}),x,z,w,d,.046,false)
  return o
 }
 const dark=(x,z,w,d)=>pool(x,z,w,d,0x080924,.85,true)
 const point=(x,z,c,p=6)=>add(new T.PointLight(c,p*.66,5.7,1.8),x,2.6,z)
 const solid=(x,z,w,d)=>blocks.push({x,z,w:w/2,d:d/2,...obstacleBounds(x,z,w,d)})
 function prop(c,x,z,w,h,baseW,baseD,lit=false){
   let obj=face(c,x,h/2,z,w,h,lit)
   if(baseW)solid(x,z,baseW,baseD)
   obj.material.transparent=true;obj.material.alphaTest=.08
   faders.push({x,z,w,d:baseD??0,h,objs:[obj]});dark(x,z,w*1.12,w*.52)
   return obj
 }
 add(new T.HemisphereLight(0xb4c8e1,0xdfc3c7,.74),0,6,0)
 const sun=add(new T.DirectionalLight(0xb0b9ec,.92),-8,9,2)
 tex.cobbles.wrapS=tex.cobbles.wrapT=tex.tracks.wrapS=tex.tracks.wrapT=T.RepeatWrapping
 tex.cobbles.repeat.set(7.5,4.4);tex.tracks.repeat.set(14,1)
 tex.water.wrapS=tex.water.wrapT=T.RepeatWrapping;tex.water.repeat.set(4,1.2)
 const sea=deck('water',0,-13.44,68,6.5,-.31,false)
 const sky=face('horizon',0,1.12,-16.47,57,4.6)
 face(0x171c50,0,5,-16.53,66,4)
 deck('cobbles',0,1.9,48,25.5,0)
 deck('tracks',0,0,47,2.32,.015)
 for(let z of [-1.21,1.21,-10.34]){
  box(0x1d2542,0,.025,z,48,.03,.12)
  box(0x9296a5,0,.052,z-.063,48,.025,.034)
 }
 // Soft reflections on wet quayside stones
 for(let j=0;j<47;j++){
  let x=-22+rand()*44,z=-10+rand()*20
  pool(x,z,.52+rand()*.76,1.6+rand()*2.4,rand()>.5?0xf78093:0x61b9d2,.105)
 }
 for(let side of [-1,1]){
  for(let j=0;j<4;j++){
   let x=side*(2.6+j*5)
   prop('shack',x,13.45,5.1,1.85,0,0,true)
   prop('tree',side*(1.4+j*5.45),12.62,2.62,2.86,0,.2)
  }
  for(let j=-9;j<11;j+=2.45)prop('tree',side*20.92,j,3.96,5.3,0,.2)
  let x=side*10.3
  box(0x183149,x,.046,5.79,8.22,.11,6.93)
  deck('green',x,5.79,8,6.68,.111)
  deck(0x68778b,x,5.7,8,1.3,.116)
  for(let z of [-8.8,-3.7,3.4,8.7]){
   let xx=side*(z===-8.8?8.2:z===-3.7?16.8:z===3.4?9.4:10.18)
   prop('tree',xx,z,3.15,4.28,.81,.67)
  }
  for(let [dx,z] of [[7,-4],[11.25,3.52],[3.58,6.85]])prop('bench',side*dx,z,1.97,1.14,1.73,.62,true)
  for(let [dx,z,c] of [[4.75,-9.47,0xffb977],[10.1,-2.16,0xff6f4b],[3.25,2.4,0x91cfd2],[16,5.4,0xff3d7e]]){
   let x=side*dx
   prop('lamppost',x,z,.99,3.62,.24,.22)
   glow(x,3.03,z+.07,2.4,2.15,c,.59);glow(x,3.05,z+.16,.84,.86,0xffebc1,.8)
   pool(x,z,3.15,4,c,.117)
   if(dx===4.75||dx===3.25)point(x,z,c,7)
  }
  for(let j=0;j<6;j++){
   const x=side*(2.5+3.1*j)
   box(0x273251,x,.43,-10.64,.18,.97,.18)
   box(0xffbd78,x,.86,-10.64,.24,.16,.24,false)
   if(j<5)for(let y of [.38,.71])box(0x233055,x+1.54*side,y,-10.64,3.1,.078,.08)
  }
  for(let i=-2;i<=2;i++){deck(0xe6bc87,side*3.26+i*.32,0,.16,2.25,.023)}
  prop('tramSign',side*8.44,1.64,.67,.67,.18,.18).position.y=1.9
  box(0x506279,side*8.44,.76,1.64,.074,1.65,.074)
 }
 // Strings of fair lights
 for(let [left,rx,z] of [[-10.1,-3.25,-1.74],[3.25,10.1,-1.74],[-16,-10,5.4],[10,16,5.4]]){
   let points=[]
   for(let i=0;i<=12;i++){
    let f=i/12,x=left+f*(rx-left),y=2.72-.72*sin(f*PI)
    points.push(vec(x,y,z))
    let c=[0xff4c60,0xffb14c,0x73fcec][i%3]
    box(c,x,y-.1,z,.088,.155,.088,false);glow(x,y-.1,z+.11,.56,.56,c,.48)
   }
   add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),20,.015,4,false),mat(0x0d152d)),0,0,0)
 }
 for(let [name,x,z,c] of [['fishShop',-13.6,-7.67,0x15eafa],['teaShop',13,7,0xff5b3a]]){
   prop(name,x,z,4.59,3.46,4.12,1.24)
   glow(x,2.95,z+.13,4.5,2.1,c,.44);point(x,z+1,c,8)
   pool(x,z+1,5,3.1,c,.093)
 }
 for(let [x,z] of [[-17,3.6],[-11.2,8.44],[17.85,-9],[-16.9,-8.5],[17.53,8.6]])prop('bench',x,z,2.2,1.24,1.9,.66,true)
 // Water sparkles and ferry
 for(let i=0;i<78;i++){
   let x=rand()*44-22,z=rand()*-5-10.7
   waves.push(deck(rand()<.5?0xed9477:0x5eccfc,x,z,.095+rand()*.52,.052,-.27,false))
 }
 const boat=face('ferry',-8,1.14,-13.83,8,2.6)
 const shipLight=glow(-8,1.17,-13.4,7,1.68,0xff9245,.36)
 const bell=prop('pierBell',0,-9.49,1.26,1.57,.51,.4)
 const beacon=glow(0,1.27,-9.2,2,2,0xffc936,.26)
 const tram=face('tram',0,1.26,0,5.17,2.56),tramShade=dark(0,0,7,2.4)
 const headlight=glow(0,.95,0,3.9,2,0xffac52,.55)
 const warnings=[-1.14,1.14].map(z=>deck(0xff2f32,0,z,43,.082,.069,false))
 const railLight=point(0,0,0xff5423,0)
 const kittens=[0,1,2].map(i=>({o:face('kit'+i+'0',0,.42,0,1.07,.97),shadow:dark(0,0,1.2,.59),glow:glow(0,0,0,1.2,1,0xffb95d,.18)}))
 const prisms=[-6.9,6.9].map(x=>{
  const o=face('obelisk',x,1.1,6.4,1.52,2.22),j=glow(x,1.2,6.6,3,3,0xff228e,.29)
  return [o,j,pool(x,6.42,3.6,3.6,0xfe08b0,.16)]
 })
 let bars=[]
 for(let i=0;i<7;i++)bars.push(box(0xf763ed,(i-3)*.23,.95,8.68,.035,1.64,.045,false))
 for(let y of [.12,1.74])bars.push(box(0x8c34b5,0,y,8.65,1.52,.12,.09,false))
 bars.push(glow(0,1,8.84,3,2.9,0xff43d1,.42))
 const treats=Array.from({length:10},()=>face('ringpie',0,.57,0,.55,.55))
 const fish=face('fish',0,0,0,.47,.28)
 const clouds=Array.from({length:15},()=>({
   shape:face('shade',0,0,0,1.5,1.55),shine:glow(0,0,0,1.43,.94,0xff2569,.55),
   shadow:dark(0,0,1.56,.79),ring:deck('shadowRing',0,0,1.6,1.6,.145,false),
   line:deck(0xff3c5c,0,0,.058,2,.16,false)
 }))
 const missiles=Array.from({length:13},()=>[box(0xff83b5,0,1,0,.23,.23,.23,false),glow(0,1,0,1.13,1.13,0xff0055,.88)])
 const poolFX=Array.from({length:74},()=>{let o=box(0xffce7b,0,0,0,.1,.1,.1,false);o.visible=false;return o})
 let nextFX=0
 function scatter(x,z,c,n){
  for(let i=0;i<n;i++){
   let o=poolFX[nextFX++%poolFX.length],a=rand()*PI*2,v=rand()*3.3+1.3
   o.visible=true;o.position.set(x,.87,z);o.material.color.set(c)
   o.userData={x:cos(a)*v,z:sin(a)*v,y:rand()*5,time:.23+rand()*.38}
  }
 }
 const shot=add(new T.Mesh(new T.RingGeometry(.88,1,24,1,-.525,1.05),new T.MeshBasicMaterial({color:0xffec92,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending})),0,.86,0)
 shot.rotation.order='YXZ';shot.rotation.x=-PI/2
 const flare=point(0,0,0xffffac,0)
 const dashTrail=Array.from({length:6},()=>glow(0,.81,0,.82,1.72,0x3affee,.72))
 function display(g,pos,dt,camera){
   const t=g.t
   sky.position.x=camera.position.x*.23
   sea.material.map.offset.x=t*.009;sea.material.map.offset.y=.022*sin(t*.9)
   waves.forEach((w,i)=>w.scale.x=.066+.38*(.5+.5*sin(t*2.2+i*3.9)))
   let arrive=g.progress==='defend'?1-g.remaining/15:['escape','won'].includes(g.progress)?1:0
   boat.position.set(-5.2*(1-arrive)+.52*sin(t*.23),.47+arrive*.7+.048*cos(t*1.42),-14.6+arrive*2.28)
   boat.scale.set(5.7+arrive*3.1,1.81+arrive*1.02,1)
   shipLight.position.copy(boat.position);shipLight.position.z+=.31
   bell.rotation.z=g.progress==='defend'?.26*sin(t*6):0;beacon.visible=g.count===3
   let tr=g.tram
   tram.visible=tramShade.visible=headlight.visible=tr.active
   tram.position.x=tramShade.position.x=tr.x;headlight.position.x=railLight.position.x=tr.x+tr.direction*2.58
   railLight.intensity=tr.active?4:0
   tram.material.transparent=true
   tram.material.depthWrite=!(Math.abs(pos.x-tr.x)<3&&pos.z<0&&pos.z>-4)
   tram.material.opacity=tram.material.depthWrite?1:.37
   warnings.forEach(o=>o.visible=tr.warning>0&&sin(t*10)>-.24)
   treats.forEach((o,i)=>{let a=g.treats[i];o.visible=!a.taken;o.position.set(a.x,.52+.12*sin(t*3+i),a.z);o.rotation.z=.17*sin(t*2+i)})
   fish.visible=!!g.fish.taken&&!g.cats[1].saved;fish.position.set(pos.x+.47,2.68,pos.z)
   for(let i=0;i<3;i++){
    let c=g.cats[i],v=kittens[i],p=c.saved?g.trail[Math.min(c.saved*9,g.trail.length-1)]||pos:c
    v.o.material.map=tex['kit'+i+((t*(c.saved?7:2))&1)]
    v.o.position.set(p.x,.49+.058*Math.abs(sin(t*6+i)),p.z)
    v.o.scale.x=pos.x<p.x?-1.07:1.07;v.shadow.position.set(p.x,.128,p.z)
    v.glow.visible=!c.saved;v.glow.position.set(p.x,.68,p.z+.14)
   }
   bars.forEach(o=>o.visible=!clearCrystals(g))
   prisms.forEach(([o,j,m],i)=>{
    o.visible=j.visible=m.visible=g.crystals[i].hp>0
    o.position.y=1.19+.14*sin(3*t+i);j.material.opacity=.12+.046*sin(t*4)
    o.material.color.set(g.crystals[i].hp===1?0xff9476:0xffffff)
   })
   clouds.forEach(({shape,shine,shadow,ring,line},i)=>{
    const e=g.enemies[i];shape.visible=shine.visible=shadow.visible=!!e
    ring.visible=line.visible=!!(e&&e.wind>0)
    if(!e)return
    shape.position.set(e.x,(e.shooter?1.45:1.02)+.13*sin(t*5+e.id),e.z)
    shape.scale.x=e.shooter?1.24:1.58;shape.scale.y=e.wind>0?1.05:1.52
    shape.rotation.z=e.charge>0?-.24*e.vx/9:.07*sin(t*4+e.id)
    shine.position.copy(shape.position);shine.position.z+=.08
    shadow.position.set(e.x,.135,e.z)
    shape.material.color.set(e.stun>0?0x96beff:e.shooter?0x8bdbff:0xffffff)
    shine.material.color.set(e.lit?0xffdf50:e.shooter?0x591dff:0xfa1252)
    shine.material.opacity=e.wind>0?.31:e.lit?.21:.105
    if(e.wind>0){
     ring.position.set(e.x,.155,e.z);ring.material.color.set(0xff3657)
     let n=e.shooter?5.5:3.09
     line.scale.z=n;line.position.set(e.x+e.dx*n/2,.164,e.z+e.dz*n/2);line.rotation.y=Math.atan2(e.dx,e.dz)
    }
   })
   missiles.forEach(([o,shine],i)=>{
    let b=g.bullets[i];o.visible=shine.visible=!!b
    if(b){o.position.set(b.x,1.08,b.z);shine.position.copy(o.position);o.rotation.z=t*5}
   })
   for(let e of g.events){
    if(e.kind==='flash'){shot.position.set(e.x,.82,e.z);shot.rotation.y=Math.atan2(-e.dz,e.dx)}
    else scatter(e.x,e.z,e.kind==='kill'||e.kind==='hit'?0xff5272:e.kind==='dash'?0x65ffeb:0xffd653,e.kind==='kill'?15:8)
   }
   for(let o of poolFX)if(o.visible){
    let a=o.userData;a.time-=dt;a.y-=10*dt
    o.position.x+=a.x*dt;o.position.y+=a.y*dt;o.position.z+=a.z*dt
    o.scale.setScalar(Math.min(.115,Math.max(0,a.time)*.49));o.visible=a.time>0
   }
   shot.visible=g.flash>0;shot.scale.setScalar((.18-g.flash)*38);shot.material.opacity=g.flash*4.5
   flare.position.set(pos.x,1.35,pos.z);flare.intensity=g.flash*28
   dashTrail.forEach((v,i)=>{v.visible=g.dash>0
    if(v.visible)v.position.set(pos.x-g.vx*i*.29,1,pos.z-g.vz*i*.29)})
   const dest=objective(g)
   let q=vec(dest.x,1.77,dest.z)
   if(dest===g.fish)q.y=3.56
   if(dest===g.bell)q.y=2.28
   if(g.crystals.includes(dest))q.y=2.87
   g.pin=q.project(camera)
   g.px=pos.x;g.pz=pos.z
 }
 return {blocks,faders,display}
}
