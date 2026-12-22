// The coast simulation runs in ground coordinates. Rendering and sound consume events.
export const bounds={left:-19.3,right:19.3,back:-10.25,front:10.15}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
const dir=(a,b)=>{const d=dist(a,b)||1;return {x:(b.x-a.x)/d,z:(b.z-a.z)/d}}
const item=(name,x,z)=>({name,x,z})
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
export function createDistrict(){
 return {
  cats:[item('POYRAZ',-4.5,-6.1),item('TARÇIN',15.3,-6.3),item('PAMUK',0,8.3)],
  crystals:[item('BATI',-6.9,6.4),item('DOĞU',6.9,6.4)].map(c=>({...c,hp:2})),
  bell:item('VAPUR',0,-9.3),fish:item('BALIK',-13.6,-7.24),tea:item('ÇAY',13,7.2),
  treats:[[-8,-3.75],[-12,2.5],[7,-7.3],[12,2.74],[-2.8,5.7],[16,8],[-16,-7.4],[2.9,-2.2],[-17,6],[1,3.8]].map(([x,z])=>item('SİMİT',x,z)),
  hp:5,maxHp:5,count:0,points:0,bag:0,combo:0,chain:0,teaCD:0,boost:0,energy:3,
  inv:0,hit:0,dash:0,dashCD:0,flash:0,fireCD:0,
  trail:[],near:null,events:[],enemies:[],bullets:[],nextId:0,nextSpawn:6,
  tram:{x:-30,z:0,direction:1,warning:0,active:false,cycle:-1},t:0,
  text:'ÜÇ KEDİYİ BUL VE SON VAPURA YETİŞ',msg:4,
  progress:'rescue',remaining:0,kills:0,ready:false,fireQueued:0
 }
}
export const clearCrystals=g=>g.crystals.every(c=>c.hp===0)
function event(g,kind,p,more={}){g.events.push({kind,x:p.x,z:p.z,...more})}
function say(g,text,time=2.3){g.text=text;g.msg=time}
export function objective(g){
 if(g.progress==='escape'||g.count===3)return g.bell
 if(!g.cats[0].saved)return g.cats[0]
 if(!g.cats[1].saved)return g.fish.taken?g.cats[1]:g.fish
 return g.crystals.find(c=>c.hp)||g.cats[2]
}
export function hint(g){
 if(g.progress==='won')return 'TAYFA GEMİDE'
 if(g.progress==='lost')return 'SEFERİ KAÇIRDIN'
 if(g.progress==='defend')return 'İSKELEDE DAYAN'
 if(g.progress==='escape')return 'VAPURA BİN'
 if(g.count===3)return 'İSKELEDE ZİLİ ÇAL'
 if(!g.cats[0].saved)return 'POYRAZ’I BUL'
 if(!g.cats[1].saved)return g.fish.taken?'TARÇIN’A BALIK GÖTÜR':'BALIKÇIDAN BALIK AL'
 return clearCrystals(g)?'PAMUK’U KURTAR':'KRİSTALLERİ KIR  '+g.crystals.filter(c=>!c.hp).length+'/2'
}
function nearby(g,p){
 let choices=[]
 for(let i=0;i<3;i++){
  const c=g.cats[i]
  if(!c.saved)choices.push({obj:c,range:1.7,kind:'cat',i,text:i===1&&!g.fish.taken?'TARÇIN AÇ':i===2&&!clearCrystals(g)?'KAFESİ İNCELE':i===1?'BALIK VER':c.name+' İLE TANIŞ'})
 }
 if(!g.fish.taken)choices.push({obj:g.fish,range:2.25,kind:'fish',text:'BALIK AL'})
 if(g.progress!=='defend')choices.push({obj:g.bell,range:1.95,kind:'bell',text:g.progress==='escape'?'VAPURA BİN':g.count<3?'SEFERİ SOR':'VAPURU ÇAĞIR'})
 if(g.teaCD<=0)choices.push({obj:g.tea,range:2.3,kind:'tea',text:'ÇAY İÇ  +2 CAN'})
 return choices.filter(c=>dist(c.obj,p)<c.range).sort((a,b)=>dist(a.obj,p)-dist(b.obj,p))[0]||null
}
export function interactWith(g,p){
 if(g.progress==='lost'||g.progress==='won')return false
 const a=nearby(g,p); if(!a)return false
 const c=a.obj
 if(a.kind==='cat'){
  if(a.i===1&&!g.fish.taken){say(g,'BALIKÇI BATIDA. TARÇIN USKUMRU SEVER.');return false}
  if(a.i===2&&!clearCrystals(g)){say(g,'MOR KRİSTALLERE İKİŞER KEZ IŞIK AT');return false}
  c.saved=++g.count;g.points+=250;event(g,'cat',c)
  say(g,g.count===3?'TAYFA TAMAM. İSKELEDE ZİLİ ÇAL':c.name+' PEŞİNDE  +250')
  g.inv=Math.max(g.inv,1.1)
 }else if(a.kind==='fish'){
  c.taken=true;g.points+=75;say(g,'USKUMRU HAZIR. TARÇIN DOĞU KIYISINDA');event(g,'pickup',c)
 }else if(a.kind==='tea'){
  g.hp=Math.min(g.maxHp,g.hp+2);g.teaCD=22;g.boost=10;g.energy=3;event(g,'tea',c);say(g,'SICAK ÇAY  /  10 SANİYE HIZ VE GÜÇ')
 }else if(a.kind==='bell'){
  if(g.count<3){say(g,'KAPTAN  /  ÜÇ KEDİ DE GELMEDEN KALKMAM');return false}
  if(g.progress==='escape'){
   g.progress='won';g.points+=500+Math.max(0,Math.ceil(180-g.t))*4+g.hp*100
   event(g,'win',c);g.near=null;return true
  }
  g.progress='defend';g.remaining=15;g.hp=Math.min(5,g.hp+2);g.energy=3;g.nextSpawn=.24
  g.enemies=[];g.bullets=[];g.inv=2;event(g,'horn',c);say(g,'VAPUR GELİYOR  /  15 SANİYE DAYAN',3.2)
 }
 g.near=null;return true
}
export function dash(g,p,dx,dz){
 if(g.dashCD>0)return
 const r=Math.hypot(dx,dz)||1
 g.dash=.155;g.dashCD=1.35;g.vx=dx/r;g.vz=dz/r;g.inv=Math.max(g.inv,.33);event(g,'dash',p)
}
function damage(g,p){
 if(g.inv>0||g.progress==='escape'||g.progress==='won'||g.progress==='lost')return
 g.hp--;g.hit=.34;g.inv=1.55;g.combo=0;g.chain=0;event(g,'hit',p)
 if(g.hp===0){g.progress='lost';event(g,'lose',p)}
 else if(g.hp<=2&&g.teaCD<=0)say(g,'GÜNEYDOĞUDAKİ ÇAYCIYA UĞRA')
}
function removeEnemy(g,e,combo=true){
 if(e.dead)return
 e.dead=true;g.kills++
 if(combo){g.combo=Math.min(g.combo+1,5);g.chain=3}
 const score=50*Math.max(1,g.combo)
 g.points+=score;event(g,'kill',e,{score})
}
function cone(p,aim,e,range,cos){
 const d=dist(p,e)
 return d<range&&(d<1.0||(e.x-p.x)*aim.x+(e.z-p.z)*aim.z>=cos*d)
}
function fire(g,p,aim){
 if(g.energy<1||g.fireCD>0||g.dash>0)return
 g.energy-=1;g.fireCD=.27;g.flash=.17;g.fireQueued=0
 event(g,'flash',p,{dx:aim.x,dz:aim.z})
 for(let e of g.enemies)if(cone(p,aim,e,7,.866)){
  e.hp-=2;e.stun=.5;event(g,'spark',e)
  if(e.hp<=0)removeEnemy(g,e)
 }
 for(let b of g.bullets)if(cone(p,aim,b,7,.805))b.dead=true
 for(let c of g.crystals)if(c.hp&&cone(p,aim,c,6.9,.925)){
  c.hp--;g.points+=50;event(g,'crack',c)
  if(!c.hp){event(g,'kill',c,{score:50});say(g,clearCrystals(g)?'KAFES AÇILDI. PAMUK SENİ BEKLİYOR':'BİR KRİSTAL DAHA KALDI')}
 }
}
function spawn(g,p){
 const final=g.progress==='defend',id=++g.nextId
 let a=id*2.4
 let x=0,z=0
 for(let i=0;i<12;i++){
  x=clamp(p.x+8.1*Math.cos(a),-19,19);z=clamp(p.z+6.7*Math.sin(a),-9.8,9.8)
  if(Math.hypot(x-p.x,z-p.z)>5.7)break
  a+=1.3
 }
 const shooter=id%4===0
 g.enemies.push({id,x,z,hp:shooter?3:2,shooter,wind:0,stun:.55,charge:0,cd:shooter?1.4:0,
  speed:final?2.55:1.4+g.count*.25+id%3*.12})
 event(g,'spawn',{x,z})
}
function traffic(g,p){
 let tr=g.tram,cycle=Math.floor((g.t+3)/15),t=(g.t+3)%15
 tr.direction=cycle%2?-1:1
 tr.active=t>=10&&t<14.8;tr.warning=t>=7&&t<10?10-t:0
 tr.x=tr.direction*((t-10)*10-24)
 if(tr.warning&&tr.cycle!==cycle){tr.cycle=cycle;event(g,'bell',tr)}
 if(tr.active){
   if(Math.abs(p.z)<.91&&Math.abs(p.x-tr.x)<2.65)damage(g,p)
   for(let e of g.enemies)if(Math.abs(e.z)<.91&&Math.abs(e.x-tr.x)<2.72)removeEnemy(g,e)
 }
}
function enemies(g,p,dt,aim,lamp){
 const final=g.progress==='defend'
 if(g.progress!=='escape'&&(g.nextSpawn-=dt)<=0){
  if(g.enemies.length<(final?10:4+g.count))spawn(g,p)
  g.nextSpawn=final?.95:Math.max(2.6,4.8-g.count*.62)
 }
 for(let e of g.enemies){
  if(e.dead)continue
  let u=dir(e,p),d=dist(e,p)
  e.stun-=dt;e.cd-=dt
  e.lit=lamp&&cone(p,aim,e,6.3,.933)
  if(e.lit){e.hp-=dt*1.35;if(e.hp<=0){removeEnemy(g,e);continue}}
  if(e.stun>0)continue
  if(e.charge>0){
   e.x+=e.vx*dt;e.z+=e.vz*dt;e.charge-=dt
   if(dist(e,p)<.79)damage(g,p)
   if(e.charge<=0)e.stun=.52
  }else if(e.wind>0){
   e.wind-=dt
   if(e.wind<=0){
    if(e.shooter){
     g.bullets.push({id:e.id+'-'+g.t,x:e.x,z:e.z,vx:e.dx*4.6,vz:e.dz*4.6,ttl:2.65})
     e.cd=2.85;event(g,'shot',e)
    }else{e.vx=e.dx*9;e.vz=e.dz*9;e.charge=.34;e.cd=1.65}
   }
  }else if(d<(e.shooter?6.6:2.35)&&e.cd<=0){
    e.wind=e.shooter?.8:.56;e.dx=u.x;e.dz=u.z
    if(d<.02)e.dx=1
  }else{
   const strafe=Math.sin(g.t*1.62+e.id)*.28,step=e.speed*dt*(e.lit?.24:1)
   const follow=e.shooter&&d<4.2?-.6:!e.shooter&&d<1.15&&e.cd>0?-.48:1
   e.x+=step*(follow*u.x+strafe*u.z);e.z+=step*(follow*u.z-strafe*u.x)
  }
  e.x=clamp(e.x,-19.6,19.6);e.z=clamp(e.z,-10.4,10.4)
  if(d>19)e.dead=true
 }
 for(let b of g.bullets){
  b.x+=dt*b.vx;b.z+=dt*b.vz;b.ttl-=dt
  if(!b.dead&&dist(b,p)<.55){b.dead=true;damage(g,p)}
 }
 g.enemies=g.enemies.filter(e=>!e.dead);g.bullets=g.bullets.filter(b=>!b.dead&&b.ttl>0)
}
export function stepDistrict(g,p,dt,aim,lamp,firing){
 if(g.progress==='lost'||g.progress==='won')return
 g.t+=dt
 for(let k of ['hit','inv','boost','teaCD','fireCD','flash','dash','dashCD','chain','msg','fireQueued'])g[k]=Math.max(0,g[k]-dt)
 if(!g.chain)g.combo=0
 g.energy=Math.min(3,g.energy+dt*(g.boost?2.4:1.17))
 if(firing||g.fireQueued>0)fire(g,p,aim)
 traffic(g,p);enemies(g,p,dt,aim,lamp)
 if(g.progress==='lost'){g.near=null;return}
 for(let q of g.treats)if(!q.taken&&dist(q,p)<.85){
  q.taken=true;g.bag++;g.points+=80;g.energy=3;event(g,'pickup',q)
  if(g.bag%3===0)g.hp=Math.min(g.maxHp,g.hp+1)
  say(g,g.bag===10?'TÜM SİMİTLER TAMAM  +500':g.bag%3===0?'ÜÇ SİMİT  +1 CAN':'SİMİT  +80   /   IŞIK DOLDU',1.3)
  if(g.bag===10)g.points+=500
 }
 if(g.progress==='defend'){
   g.remaining=Math.max(0,g.remaining-dt)
   if(!g.remaining){
    g.progress='escape';g.enemies=[];g.bullets=[];g.inv=0;event(g,'horn',p);say(g,'VAPUR YANAŞTI. ZİLE DÖN VE BİN')
   }
 }
 if(!g.trail.length||dist(g.trail[0],p)>.105){g.trail.unshift({x:p.x,z:p.z});if(g.trail.length>36)g.trail.pop()}
 g.near=nearby(g,p)
}
