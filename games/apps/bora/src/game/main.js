import {buildCoast} from './coast.js'
import {createDistrict,stepDistrict,interactWith,dash,bounds} from './district.mjs'
import {makeAudio} from './music.js'
import {movePlayer,obstacleBounds} from './collision.mjs'
import * as T from 'three'
import sockets from './sockets.json'
import {makeHud} from './ui.js'
import info from './animations.json'
import {measure,modalOpen,setChapter,snapshot,subscribe,toggleMuted,view} from './bridge.ts'
const art=Object.fromEntries(Object.entries(import.meta.glob('../../art/*.png',{eager:true,query:'?url',import:'default'}))
 .map(([file,url])=>[file.split('/').pop().slice(0,-4),url]))
const $=id=>document.getElementById(id),ui=$('ui')
const vec=(...a)=>new T.Vector3(...a),pi=Math.PI,clamp=T.MathUtils.clamp
async function play(){
 const renderer=new T.WebGLRenderer({canvas:$('world'),alpha:false,antialias:false,powerPreference:'high-performance'})
 renderer.autoClear=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-8,8,5,-5,.1,65)
 scene.background=new T.Color(0x101124)
 const tex={},loader=new T.TextureLoader()
 await Promise.all(Object.entries(art).map(async([key,s])=>{
 let m=await loader.loadAsync(s)
 m.colorSpace=T.SRGBColorSpace;m.magFilter=m.minFilter=T.NearestFilter;m.generateMipmaps=false;tex[key]=m
 }))
 const hud=makeHud(ui,tex.bora.image)
 const cube=new T.BoxGeometry(),plane=new T.PlaneGeometry()
 const mats=new Map()
 function material(v,unlit=false){
 if(v.isMaterial)return v
 const k=(unlit?'b':'l')+v
 if(!mats.has(k)){
 let props=tex[v]?{map:tex[v],alphaTest:.45}:{color:v}
 mats.set(k,unlit?new T.MeshBasicMaterial(props):new T.MeshLambertMaterial(props))
 }
 return mats.get(k)
 }
 function put(geo,m,x,y,z,sx,sy,sz,shadow=false,unlit=false){
 let o=new T.Mesh(geo,material(m,unlit));o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.receiveShadow=!unlit;o.castShadow=shadow;scene.add(o);return o
 }
 function box(m,x,y,z,w,h,d,sh=false,unlit=false){return put(cube,m,x,y,z,w,h,d,sh,unlit)}
 function face(m,x,y,z,w,h,lit=false){return put(plane,m,x,y,z,w,h,1,false,lit)}
 function floor(m,x,z,w,h,y=.009){let f=face(m,x,y,z,w,h);f.rotation.x=-pi/2;return f}
 let blocks=[],faders=[]
 function obstacle(x,z,w,d){blocks.push({x,z,w:w*.5,d:d*.5,...obstacleBounds(x,z,w,d)})}
 function point(col,power,x,y,z,r){let p=new T.PointLight(col,power,r,1.65);p.position.set(x,y,z);scene.add(p);return p}
 function haloTex(power){
 let canvas=document.createElement('canvas');canvas.width=canvas.height=128
 let g=canvas.getContext('2d'),a=g.createRadialGradient(64,64,0,64,64,64)
 for(let j=0;j<=16;j++)a.addColorStop(j/16,'rgba(255,255,255,'+Math.pow(1-j/16,power)+')')
 g.fillStyle=a;g.fillRect(0,0,128,128);return new T.CanvasTexture(canvas)
 }
 const halo=haloTex(2.5),shade=haloTex(1.05)
 function glow(c,x,y,z,w,h,opacity=.42){
 let o=new T.Sprite(new T.SpriteMaterial({map:halo,color:c,blending:T.AdditiveBlending,transparent:true,depthWrite:false,opacity:opacity*.52}))
 o.position.set(x,y,z);o.scale.set(w,h,1);o.renderOrder=4;scene.add(o);return o
 }
 function shadow(x,z,w,d,alpha=.85){
 return floor(new T.MeshBasicMaterial({color:0x050716,map:shade,transparent:true,opacity:alpha,depthWrite:false}),x,z,w,d,.023)
 }
 function wire(points,color,r=.025){
 const curve=new T.CatmullRomCurve3(points.map(a=>vec(...a)))
 let o=new T.Mesh(new T.TubeGeometry(curve,16,r,5,false),material(color));scene.add(o);return o
 }
 function banner(x,y,z,width,height,col){
 let m=new T.MeshBasicMaterial({color:col,blending:T.AdditiveBlending,opacity:.085,transparent:true,depthWrite:false,side:T.DoubleSide})
 let o=face(m,x,y-height*.5,z,width,height);o.rotation.z=-.23;return o
 }
 let amb=new T.HemisphereLight(0x9bb7ee,0x7c668e,.82);scene.add(amb)
 let sun=new T.DirectionalLight(0xb5d4ff,1.1);sun.position.set(-6,7,2);scene.add(sun)
 tex.floor.wrapS=tex.floor.wrapT=T.RepeatWrapping;tex.floor.repeat.set(4,2.5)
 floor('floor',0,1,24,15,0)
 box(0x303c59,0,2.6,-5.4,25,5.5,.54)
 for(let x=-10.5;x<=11;x+=3)face('wall',x,2.45,-5.105,3,5.2)
 for(let s of [-1,1]){
  box(0x17293e,s*11.75,2.5,1.25,.5,5,12.8)
  for(let z=-4;z<7;z+=3){let f=face('wall',11.45*s,2.5,z,3,5);f.rotation.y=-s*pi/2}
  for(let z=-4;z<7;z+=2.7)box(0x162435,11.3*s,2.1,z,.4,4.3,.26)
 }
 for(let x of [-10,-6.4,-2.2,4.9,9.6]){
  box(0x1d2b43,x,2.25,-5,.32,4.5,.4)
  box(0x546679,x-.1,2.2,-4.78,.07,4.4,.06)
  for(let y of [.2,1.7,3.2])box(0x15223b,x,y,-4.88,.45,.25,.36)
 }
 for(let y of [3.48,3.68]){
  box(y<3.5?0xa33c26:0x25344d,0,y,-4.75,24,.16,.2)
  for(let x=-11;x<12;x+=2.3)box(0x555469,x,y,-4.74,.095,.246,.24)
 }
 for(let x of [-9.3,-6.5,3.9,10.6]){
  for(let dx of [0,.19]){box(dx?0x335571:0x873947,x+dx,1.7,-4.66,.15,3.4,.17)
  for(let y of [.2,.9,2.7])box(0x18213a,x+dx,y,-4.66,.21,.11,.2)}
 }
 let fans=[]
 for(let x of [-8.35,5.96,7.09,10.48]){
  box(0x18233b,x,2.56,-4.85,1.08,1.08,.25)
  fans.push(face('fan',x,2.56,-4.69,1,1))
  for(let y=2.2;y<3;y+=.19)box(0x25283f,x,y,-4.63,1,.022,.04)
 }
 for(let j=0;j<4;j++){
  wire([[-7,3.82,-4.32],[-5.3,3.5-j*.19,-4.23],[-3.6,3-j*.17,-4.19],[-1.68,3.5,-4.41]],0x0d1328,.024)
  wire([[3.5,3.45,-4.2],[5.4,3.1-j*.16,-4.2],[8.5,3.46,-4.5],[11.45,2.3-j*.35,-4.36]],0x090f21,.023)
 }
 // Main lift
 let gx=1.25
 box(0x101629,gx,1.61,-4.91,4.6,3.4,.4)
 face('glass',gx,1.57,-4.694,3.94,2.62)
 for(let x of [-1.45,-.78,.78,1.45])box(0x142037,gx+x,1.42,-4.667,.082,2.82,.04)
 const backLight=point(0x72eafa,0,gx,1.43,-4.36,5.6)
 const gate=face('shutter',gx,1.46,-4.61,4.1,2.94)
 for(let x of [gx-2.15,gx+2.15]){
  box(0x313753,x,1.52,-4.66,.29,3.14,.57)
  box(0x7d5360,x,1.52,-4.34,.085,3.13,.08)
  face('hazard',x,.54,-4.277,.92,.19).rotation.z=pi/2
 }
 box(0x161d32,gx,3,-4.65,4.7,.31,.8)
 face('sign',gx,3.12,-4.19,1.96,.48,true)
 for(let x of [gx-1.67,gx+1.67])face(0xff7342,x,3,-4.2,.4,.082,true)
 floor('hazard',gx,-4,4.2,.29)
 for(let x of [gx-2.2,gx+2.2]){
  floor(0xb79253,x,-2.05,.066,4.1)
  floor(0xb79253,x+(x<gx?.38:-.38),-.02,.8,.065)
 }
 const red=point(0xff331c,6,gx,2.85,-3.96,5),warning=glow(0xff3c23,gx,3.05,-3.92,5,2.5,.7)
 let boxX=-1.57
 box(0x151c2c,boxX,1.18,-4.71,.98,1.33,.5,true)
 face('panel',boxX,1.18,-4.437,.98,1.33)
 const status=face(0xff3027,boxX,1.92,-4.42,.43,.08,true)
 let switchGlow=glow(0xff2c16,boxX,1.96,-4.35,.88,.7,.9)
 face('poster',-2.65,1.58,-5.04,.78,1.1)
 // Blue window and vending machine
 face('glass',-4.6,2.28,-5.06,3.1,1.85,true)
 glow(0x389aca,-4.6,2.54,-4.31,6,4,.52)
 for(let x of [-5.38,-4.88,-4.12,-3.64])banner(x-.3,2.54,-4.02,.22,2.52,0x4babc2)
 box(0x361b33,-6.06,1.16,-4.28,1.35,2.32,1.02,true)
 face('vend',-6.06,1.16,-3.75,1.36,2.36,true)
 obstacle(-6.06,-4.28,1.35,1.02);shadow(-6,-4,3.4,2.8)
 point(0x89e3ff,3,-5.9,1.48,-3.53,2.5);glow(0x6cd9ff,-6.06,1.31,-3.56,2.5,2.1,.31)
 face('poster',4.48,1.75,-5.05,.74,1.04)
 for(let x of [6.91,9.28,-9.6]){
 box(0x151529,x,1.05,-4.26,2.35,2.1,1.15,true);face('rack',x,1.1,-3.66,2.46,2.2)
 obstacle(x,-4.28,2.35,1.15);shadow(x,-4,4,2.9)
 }
 function lamp(x,y,z,c,w){
 box(0x10152a,x,y+.117,z,w+.27,.23,.37)
 box(c,x,y,z,w,.088,.22,false,true)
 point(c,5.9,x,y-.3,z+.36,5.2);glow(c,x,y,z+.25,w*2.3,1.66,.62)
 }
 lamp(-4.53,3.32,-4.32,0x79ffeb,2.08);lamp(7.76,3.26,-4.08,0x7adffd,2.4)
 point(0x00afd6,10,-3,2.9,-2.4,6.5)
 point(0x3959ff,9,5.8,2.5,1,6)
 point(0xff5533,9,-8,2.3,2.9,6)
 point(0xe73940,6,8.3,1.7,5.5,6)
 point(0x28e8dc,8,-1,2.2,6,5.2)
 const power=point(0xffe3ad,0,0,4,0,14)
 function stack(x,z,w,d,h,n=1){
 let objs=[]
 obstacle(x,z,w,d);shadow(x,z,2*w,2*d+.65)
 objs.push(box('pallet',x,.12,z,w+.14,.24,d+.14))
 for(let i=0;i<n;i++){
 let b=box(i===0?'crate':'box',x,.24+h*(i+.5),z,w*(1-i*.15),h,d*(1-i*.15),true)
 b.rotation.y=(i?-1:1)*.035;objs.push(b)
 }
 for(let o of objs){o.material=o.material.clone();o.material.transparent=true;o.material.alphaTest=.09}
 faders.push({x,z,w,d,h:h*n+.24,objs})
 }
 stack(-4.44,-1.48,1.27,1.07,.85);stack(-7.64,-1.86,1.62,1.43,1.25,2)
 stack(5.66,-1.69,1.38,1.2,1.06,2);stack(7.08,-1.54,1.15,1,1.23)
 stack(-5.82,3.93,1.84,1.66,1.46,2);stack(-4.27,4.07,1.16,1.34,1.21)
 stack(6.31,4.7,1.6,1.35,1.38,2);stack(4.84,4.2,1.28,1.26,1.1)
 stack(9.52,1.35,1.34,1.57,1.3,2)
 stack(-8.61,5.65,1.6,1.35,1.1);stack(1.03,6.38,1.63,1.26,.81)
 for(let s of [-1,1]){
  for(let k=0;k<8;k++)floor(0xa59456,s*3,1+k*.74,.09,.49)
  for(let k=0;k<6;k++)floor(0xba8e59,3.65*s+k*s*.99,2.16,.81,.084)
  floor('hazard',s*7.5,6.85,6.8,.28)
  box(0x233349,s*5.75,.12,7.1,11.5,.24,.22)
 }
 for(let x of [-7.55,-3.13,3.9,9.84]){floor('vent',x,.56,1.38,.75,.016)}
 let seed=380,rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
 for(let i=0;i<32;i++){
  let x=rand()*21-10.5,z=rand()*10-4
  if(Math.abs(x)<2.7)continue
  let f=floor(rand()<.5?0xac997e:0x777777,x,z,.26,.36,.017);f.rotation.z=rand()*3
 }
 let sparks=new T.BufferGeometry(),parts=new Float32Array(160*3)
 for(let j=0;j<parts.length;j+=3){parts[j]=rand()*23-11.5;parts[j+1]=rand()*3.8;parts[j+2]=rand()*12-5}
 sparks.setAttribute('position',new T.BufferAttribute(parts,3))
 let dust=new T.Points(sparks,new T.PointsMaterial({color:0xfff5cb,size:1.5,transparent:true,opacity:.35,sizeAttenuation:false,depthWrite:false}));scene.add(dust)
 const fuse=face('fuse',-4.44,1.45,-1.48,.68,.57,true),loot=glow(0xffbf27,-4.44,1.43,-1.47,2,1.8,.8)
 let lootLight=point(0xffbe2a,1,-4.44,1.63,-1.43,2.2)
 const warehouse=new T.Group(),outside=new T.Group()
 warehouse.add(...scene.children.slice());scene.add(warehouse,outside);outside.visible=false
 const sound=makeAudio()
 let yard
 // Animated billboards stay on the floor. Pixel rows are counted from the top.
 let boraMap=tex.bora;boraMap.repeat.set(1/24,1/24)
 const movementMaps={walk:tex.move_walk,run:tex.move_run,sneak:tex.move_sneak}
 for(let map of Object.values(movementMaps))map.repeat.set(1/32,1/16)
 let hero=new T.Mesh(new T.PlaneGeometry(1,1).translate(0,.5-11/96,0),new T.MeshBasicMaterial({map:boraMap,alphaTest:.5,transparent:true}))
 hero.renderOrder=5;hero.scale.set(2.54,2.54/.852,1);scene.add(hero)
 const footShadow=shadow(0,0,1.75,1.12,1),under=shadow(0,0,1.02,.66,1)
 const light=new T.SpotLight(0xffdf99,19,8.8,.355,.52,1.31)
 light.castShadow=true;light.shadow.mapSize.set(512,512);light.shadow.bias=-.0006;light.shadow.normalBias=.025
 light.shadow.camera.near=.09;scene.add(light,light.target)
 const beam=new T.Mesh(new T.ConeGeometry(1,1,24,1,true).translate(0,-.5,0),new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
  vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(1.,.78,.30,.032*pow(v.y,2.6));}'}))
 scene.add(beam)
 const lampHalo=glow(0xffe689,0,0,0,.76,.76,.73)
 const pos=vec(0,0,.56),target=vec(0,0,0),aim=vec(1,0,-.22).normalize(),eye=vec(0,1,0),up=vec(0,.852,-.524).normalize(),down=vec(0,-1,0)
 let marker=vec(), pointer=new T.Vector2(), ray=new T.Raycaster(),mouse=false,vel=vec(),screenW=0,screenH=0
 // A low resolution world pass, two soft glow passes and a depth-aware focus band.
 const targetType=renderer.extensions.has("EXT_color_buffer_float")?T.HalfFloatType:T.UnsignedByteType
 const rt=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1),type:targetType,magFilter:T.NearestFilter,minFilter:T.NearestFilter})
 const soft1=new T.WebGLRenderTarget(1,1,{depthBuffer:false,type:targetType}),soft2=soft1.clone()
 const post=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
 const vert='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'
 const blur=new T.ShaderMaterial({uniforms:{src:{value:null},delta:{value:new T.Vector2()},first:{value:0}},vertexShader:vert,
 fragmentShader:`varying vec2 v;uniform sampler2D src;uniform vec2 delta;uniform float first;
 vec3 light(vec2 uv){vec3 c=texture2D(src,uv).rgb;return mix(c,max(c-.42,vec3(0.)),first);}
 void main(){vec3 c=light(v)*.23;
 for(int i=1;i<6;i++){float w=.162*exp(-.112*float(i*i));c+=w*(light(v+delta*float(i))+light(v-delta*float(i)));}
 gl_FragColor=vec4(c,1.);}`})
 const resolve=new T.ShaderMaterial({uniforms:{src:{value:rt.texture},depth:{value:rt.depthTexture},blurred:{value:soft2.texture},pixel:{value:new T.Vector2()},focus:{value:0},fx:{value:1}},
 vertexShader:vert,fragmentShader:`varying vec2 v;uniform sampler2D src,depth,blurred;uniform vec2 pixel;uniform float focus,fx;
 void main(){
 float dist=(texture2D(depth,v).r-focus)*64.9;
 float k=fx*smoothstep(1.9,6.3,abs(dist));
 float edge=fx*smoothstep(.27,.49,abs(v.y-.5));
 k=max(k*.62,edge*.53);
 vec3 c=texture2D(src,v).rgb;
 if(k>.015){
  vec3 sum=c*2.;vec2 dir=vec2(1.,0.);
  for(int i=0;i<12;i++){dir=mat2(-.737,-.675,.675,-.737)*dir;sum+=texture2D(src,v+dir*(.44+float(i)*.22)*pixel*k*1.7).rgb;}
  c=mix(c,sum/14.,k);
 }
 vec3 glow=texture2D(blurred,v).rgb;
 c+=glow*fx*.235;
 c=(c*(2.4*c+.045))/(c*(2.22*c+.58)+.17);
 c=pow(max(c,vec3(0.)),vec3(.467));
 c=c*vec3(1.02,1.,1.01)+vec3(.011,.018,.04);
 vec2 q=(v-.5)*vec2(1.05,1.);
 c*=1.-fx*.44*smoothstep(.12,.75,length(q));
 gl_FragColor=vec4(c,1.0);
 }`})
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),blur);quad.frustumCulled=false;post.add(quad)
 function size(){
 measure(ui)
 let aspect=view.w/view.h,hh=state.g?Math.min(8.5,Math.max(5.5,5.4/aspect)):Math.min(7,Math.max(4.8,4.45/aspect)),hw=hh*aspect
 camera.left=-hw;camera.right=hw;camera.top=hh;camera.bottom=-hh;camera.updateProjectionMatrix()
 screenH=clamp(Math.round(view.h/2),320,540);screenW=Math.round(screenH*aspect)
 renderer.setSize(screenW,screenH,false);rt.setSize(screenW,screenH)
 soft1.setSize(Math.ceil(screenW/3),Math.ceil(screenH/3));soft2.setSize(soft1.width,soft1.height)
 resolve.uniforms.pixel.value.set(1/screenW,1/screenH);hud.size()
 }
 function render(){
 renderer.setRenderTarget(rt);renderer.render(scene,camera)
 if(state.fx){
 quad.material=blur;blur.uniforms.src.value=rt.texture;blur.uniforms.delta.value.set(2/screenW,0);blur.uniforms.first.value=1
 renderer.setRenderTarget(soft1);renderer.render(post,ortho)
 blur.uniforms.src.value=soft1.texture;blur.uniforms.delta.value.set(0,2/screenH);blur.uniforms.first.value=0
 renderer.setRenderTarget(soft2);renderer.render(post,ortho)
 }
 quad.material=resolve;resolve.uniforms.fx.value=state.fx?1:0;resolve.uniforms.focus.value=(hero.position.distanceTo(camera.position)-.1)/64.9
 renderer.setRenderTarget(null);renderer.render(post,ortho)
 }
 const state={touch:matchMedia('(pointer:coarse)').matches,stick:null,fx:true,lamp:true,stage:0,viewer:false,va:2,vd:2,vt:0,paused:false,near:false,clock:0,dir:2,action:'idle',index:0}
 const keys=new Set(),key=k=>keys.has(k)
 let phase=0,interact=0,gateY=0,goal=vec()

 let firing=false
 const hush=()=>{if(!!state.muted!==snapshot().muted)state.muted=sound.mute()}
 hush();subscribe(hush)
 const finished=()=>state.g&&['lost','won'].includes(state.g.progress)
 function enterShore(){
  if(!yard)yard=buildCoast(tex,outside,halo,shade)
  keys.clear();state.stick=null;state.hold=false;state.g=createDistrict()
  state.lamp=true;state.near=false;state.viewer=false;mouse=false;firing=false
  state.clock=0;interact=phase=0
  blocks=yard.blocks;faders=yard.faders;warehouse.visible=false;outside.visible=true
  under.position.y=footShadow.position.y=.124
  pos.set(1.92,0,-7.9);target.set(1.92,1.29,-8.12);vel.set(0,0,0);aim.set(-1,0,.1).normalize()
  setChapter('sahil');state.g.ready=false;state.g.best=getScore();sound.effect('horn');size()
 }
 function getScore(){try{return Number(localStorage.getItem('bora-balik'))||0}catch{return 0}}
 function presentCoast(g,dt){
  yard.display(g,pos,dt,camera)
  for(let e of g.events)sound.effect(e.kind)
  if(g.ready)sound.tick(g.t,g.progress==='defend')
  if(g.progress==='won'&&g.points>g.best){
   g.best=g.points
   try{localStorage.setItem('bora-balik',String(g.best))}catch{}
  }
  g.events.length=0
 }
 function use(){
  if(state.g){
   state.g.ready=true
   if(finished()){enterShore();return}
   if(!state.hold&&interact<=0&&interactWith(state.g,pos)){
    interact=.35
    // Boarding ends the simulation immediately, before another frame can run.
    if(finished())presentCoast(state.g,0)
   }
   return
  }
 if(state.near&&interact<=0&&state.stage<2){interact=.67;state.stage++;state.near=false}
 else if(state.stage===2&&state.near&&interact<=0)enterShore()
 }
 function runDash(){
  if(!state.g||finished()||state.hold||state.viewer)return
  let x=state.stick?.x??(+key('KeyD')-key('KeyA')),z=state.stick?.z??(+key('KeyS')-key('KeyW'))
  if(!x&&!z){x=aim.x;z=aim.z}
  dash(state.g,pos,x,z)
 }
 function pause(){
  state.hold=!state.hold;keys.clear();firing=false;state.stick=null
  if(!state.hold)ui.focus({preventScroll:true})
 }
 function viewerSet(delta){state.va=(state.va+delta+9)%9;state.vt=0;state.paused=false}
 addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey||modalOpen())return
 // On the bar's buttons and links these keys are the page's; walking hands the keyboard back to the game.
 const bar=e.target.closest?.('button,a')
 if(bar&&['Space','Enter'].includes(e.code))return
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space'].includes(e.code))e.preventDefault()
 if(e.repeat)return
 if(bar&&/^Key[WASD]$/.test(e.code))ui.focus({preventScroll:true})
 sound.unlock()
 if(e.code==='KeyM'){toggleMuted();return}
 if(e.code==='Escape'&&!state.viewer&&state.g&&!finished()){pause();return}
 if(state.hold){if(e.code==='KeyE')pause();return}
 if(state.g&&e.code==='Space'&&!state.viewer){runDash();return}
 if(state.g&&e.code==='KeyR'&&finished()){location.href=location.href.split('#')[0];location.reload();return}
 if(e.code==='KeyV'||e.code==='Escape'&&state.viewer){state.viewer=!state.viewer;keys.clear();firing=false;state.stick=null;state.vt=0;return}
 if(state.viewer){
 if(e.code==='Space')state.paused=!state.paused
 if(e.code==='ArrowLeft'||e.code==='ArrowRight')state.vd=(state.vd+(e.code==='ArrowLeft'?1:7))%8
 if(e.code==='ArrowDown'||e.code==='ArrowUp')viewerSet(e.code==='ArrowDown'?1:-1)
 if(/^Digit[1-9]$/.test(e.code))viewerSet(Number(e.code.slice(-1))-1-state.va)
 return
 }
 keys.add(e.code)
 if(e.code==='KeyF')state.lamp=!state.lamp
 if(e.code==='KeyE')use()
 if(e.code==='KeyH')state.fx=!state.fx
 },true)
 addEventListener('keyup',e=>keys.delete(e.code));addEventListener('blur',()=>{keys.clear();state.stick=null;firing=false;if(state.g&&!finished()&&!state.viewer)state.hold=true})
 function aimPointer(e){mouse=true;pointer.set(2*(e.clientX-view.x)/view.w-1,1-(e.clientY-view.y)/view.h*2)}
 
 ui.addEventListener('pointermove',e=>{
   if(state.viewer)return
   if(state.stick?.id===e.pointerId){
    const t=state.stick
    let x=(e.clientX-view.x)-t.startX,z=(e.clientY-view.y)-t.startY,r=Math.max(1,Math.hypot(x,z)),sp=clamp((r-5)/44,0,1)
    t.x=x/r*sp;t.z=z/r*sp;return
   }
   if(e.pointerType!=='touch'||e.pointerId===state.lookId)aimPointer(e)
 })
 function release(e){
   if(e.pointerType!=='touch'||e.pointerId===state.lookId)firing=false
   if(e.pointerId===state.stick?.id)state.stick=null
   if(e.pointerId===state.lookId)state.lookId=null
 }
 ui.addEventListener('pointerup',release);ui.addEventListener('pointercancel',release)
 ui.addEventListener('contextmenu',e=>e.preventDefault())
 ui.addEventListener('pointerdown',e=>{
 sound.unlock()
 if(state.hold){pause();return}
 if(state.viewer){let hit=hud.hit(e);if(hit)hit();return}
 if(state.g){
   const hit=hud.hit(e)
   if(hit){if(hit==='use')use();else if(hit==='pause')pause();else if(hit==='dash')runDash();else if(hit==='sound')toggleMuted();return}
   if(finished()){if(e.pointerType==='touch')enterShore();return}
   if(e.button===2){runDash();return}
 }
 if(e.pointerType==='touch'){
  state.touch=true;ui.setPointerCapture(e.pointerId)
  let x=(e.clientX-view.x)/view.w,y=(e.clientY-view.y)/view.h
  if(!state.g&&x>.71&&y<.16){state.lamp=!state.lamp;return}
  if(!state.g&&x>.74&&y>.81){state.stick=null;state.viewer=true;return}
  if(!state.g&&state.near&&Math.abs(x-.5)<.22&&y>.7){use();return}
  if(x<.48&&!state.stick){state.stick={id:e.pointerId,startX:(e.clientX-view.x),startY:(e.clientY-view.y),x:0,z:0};return}
  state.lookId=e.pointerId
 }
 aimPointer(e)
 if(state.g&&e.button===0){
  ui.setPointerCapture(e.pointerId);firing=true;state.g.fireQueued=.16;state.lamp=true
 }
 })
 ui.addEventListener('pointerleave',()=>{mouse=false})
 new ResizeObserver(size).observe(ui);addEventListener('resize',size);size()
 // Hold the last sprite direction in a narrow band either side of a sector boundary.
 function sector(x,z,prior){
  const continuous=(Math.atan2(x,z)*4/pi+8)%8
  if(prior!==undefined && Math.abs((continuous-prior+12)%8-4)<.585)return prior
  return Math.round(continuous)%8
 }
 function move(dt){
 const before=pos.clone()
 const pad=state.stick,low=key('KeyC'),fast=pad?Math.hypot(pad.x,pad.z)>.82:!low&&(key('ShiftLeft')||key('ShiftRight'))
 const g=state.g
 const speed=interact>0?0:g?(low?2.1:fast?6.32:3.87)*(g.boost?1.19:1):low?1.08:fast?4.32:2.02
 let dx=+key('KeyD')-key('KeyA'),dz=+key('KeyS')-key('KeyW')
 if(pad){dx=pad.x;dz=pad.z}
 vel.lerp(vec(dx,0,dz).normalize().multiplyScalar(speed),1-Math.exp(-dt*29))
 if(g?.dash>0)vel.set(g.vx*15.8,0,g.vz*15.8)
 movePlayer(pos,vel,dt,blocks,g?bounds:undefined)
 const delta=pos.clone().sub(before)
 const travel=dt>0?delta.length()/dt:0
 if(g){
  target.lerp(vec(pos.x,1.29,pos.z-.22),1-Math.exp(-dt*8.7))
  target.x=clamp(target.x,-Math.max(0,21.6-camera.right),Math.max(0,21.6-camera.right))
  target.z=clamp(target.z,-8.55,6.71)
 }else{
 target.lerp(vec(pos.x*.76,1.08,pos.z*.72),1-Math.exp(-dt*7))
 target.z=clamp(target.z,-2.15,3.15)
 if(camera.right<5)target.x=pos.x*.89
 target.x=clamp(target.x,-Math.max(0,11.52-camera.right),Math.max(0,11.52-camera.right))
 }
 camera.position.copy(target).add(vec(0,.524,.852).normalize().multiplyScalar(24))
 camera.lookAt(target);camera.updateMatrixWorld()
 hero.position.copy(pos);hero.position.y=.045
 under.position.x=footShadow.position.x=pos.x;under.position.z=footShadow.position.z=pos.z
 if(mouse&&!state.viewer){
 ray.setFromCamera(pointer,camera)
 let dp=ray.ray.intersectPlane(new T.Plane(eye,-1.14),vec())
 if(dp){dp.sub(pos);dp.y=0;if(dp.length()>.42)aim.copy(dp.normalize())}
 }
 if(!g){
 if(state.stage===0)goal.set(-4.44,0,-1.48);else goal.set(boxX,0,-4.1)
 if(state.stage===2)goal.set(gx,0,-4.1)
 state.near=goal.distanceTo(pos)<1.73&&interact<=0
 }else{
 if(dx||dz||firing||g.dash||g.fireQueued)g.ready=true
 stepDistrict(g,pos,g.ready?dt:0,aim,state.lamp,firing)
 state.near=!!g.near
 if(g.dash<=0&&vel.length()>8)vel.setLength(speed)
 }
 let dir=sector(aim.x,aim.z,state.dir)
 if(interact>0&&!g){let trg=state.stage===1?vec(-4.44,0,-1.48):vec(boxX,0,-4.1);trg.sub(pos);dir=(Math.round(Math.atan2(trg.x,trg.z)*4/pi)+8)%8}
 let action=g?.hit>.14?'hurt':interact>0?'use':travel>.15?(low?'sneak':fast?'run':'walk'):(low?'crouch':'idle')
 // Preserve the gait across aiming and speed changes. Feet move forward in
 // animation time even during retreats. The actual displacement drives the feet.
 let locomotion=movementMaps[action]
 if(action!==state.action&&!(locomotion&&movementMaps[state.action]))phase=0
 state.action=action
 state.dir=dir
 let l,index
 if(locomotion){
  const strideDir=sector(delta.x,delta.z,state.strideDir)
  state.strideDir=strideDir
  const diff=Math.abs((strideDir-dir+12)%8-4)
  const strideFactor=diff>=3?.8:diff===2?.89:1
  const pixelsPerStep=action==='run'?10:action==='sneak'?3.96:5.5
  phase=(phase+delta.length()*96/(2.54*pixelsPerStep*strideFactor))%8
  index=Math.floor(phase)
  const slot=64*dir+8*strideDir+index
  locomotion.offset.set((slot%32)/32,1-(Math.floor(slot/32)+1)/16)
  hero.material.map=locomotion
  const [x,y,pitch]=sockets[action][slot]
  l={x,y,pitch}
 }else{
  const clip=info.clips[action+'_'+info.directions[dir]]
  phase=(phase+dt*clip.fps)%8
  index=action==='use'?clamp(Math.floor(g?(.35-interact)*22:(.67-interact)*12),0,7):Math.floor(phase)
  const frame=clip.frames[index]
  hero.material.map=boraMap
  boraMap.offset.set(frame.x/2304,1-(frame.y+96)/2304)
  l=frame.flashlight
 }
 state.index=index
 interact=Math.max(0,interact-dt)
 let p=hero.position.clone().addScaledVector(eye,(85-l.y)*2.54/(96*.852))
 p.x+=(l.x-48)*2.54/96
 lampHalo.position.copy(p).addScaledVector(camera.position.clone().sub(target).normalize(),.12)
 hero.material.color.setScalar(state.lamp?1:.71)
 if(g?.hit>0)hero.material.color.set(0xff6969)
 else if(g?.inv>0&&Math.sin(g.t*30)>0)hero.material.color.set(0x69ffff)
 lampHalo.visible=state.lamp&&Math.abs(dir-4)>1
 lampHalo.material.opacity=.26+.035*Math.sin(state.clock*32)
 // The light follows the mouse continuously while the character uses 8 facing angles.
 let origin=vec(p.x,p.y,pos.z+aim.z*.21),beamDir=vec(aim.x,-.24+l.pitch*-.006,aim.z).normalize()
 light.position.copy(origin);light.target.position.copy(origin).add(beamDir)
 light.intensity=state.lamp?19:0;light.visible=state.lamp
 let len=6.4
 for(let b of blocks){
 let a=ray.ray; a.origin.copy(origin);a.direction.copy(beamDir)
 let hit=a.intersectBox(new T.Box3(vec(b.x-b.w,0,b.z-b.d),vec(b.x+b.w,1.44,b.z+b.d)),vec())
 if(hit)len=Math.min(len,origin.distanceTo(hit)+.15)
 }
 if(!g&&beamDir.z<-.01)len=Math.min(len,(-4.54-origin.z)/beamDir.z)
 beam.visible=state.lamp&&len>.12
 beam.position.copy(p);beam.quaternion.setFromUnitVectors(down,beamDir)
 beam.scale.set(.295*len,len,.295*len)
 for(let stack of faders){
 let hidden=Math.abs(pos.x-stack.x)<stack.w/2+.37&&pos.z<stack.z&&stack.z-pos.z<stack.h*1.64+stack.d/2
 for(let o of stack.objs){o.material.opacity=T.MathUtils.damp(o.material.opacity,hidden?.16:1,15,dt);o.material.depthWrite=!hidden}
 }
 state.mouse=mouse;state.cursor=pointer
 if(g){
  presentCoast(g,dt);return
 }
 const t=state.clock,enabled=state.stage===2&&interact<.4,carry=state.stage===2||state.stage===1&&interact<.4
 fuse.visible=loot.visible=!carry;lootLight.intensity=carry?0:1.22+.4*Math.sin(t*3)
 fuse.position.y=loot.position.y=1.46+.08*Math.sin(t*3)
 red.intensity=enabled?0:4+.77*Math.cos(t*4)
 warning.visible=!enabled;switchGlow.material.color.set(enabled?0x42ffbf:0xff251a);status.material.color.copy(switchGlow.material.color)
 power.intensity=T.MathUtils.damp(power.intensity,enabled?16:0,6,dt)
 backLight.intensity=gateY*2.35
 gateY=T.MathUtils.damp(gateY,enabled?2.6:0,3,dt)
 tex.shutter.repeat.y=1-gateY/2.94;gate.scale.y=2.94-gateY;gate.position.y=1.46+gateY*.5
 for(let f of fans)f.rotation.z+=dt*(enabled?3:.64)
 dust.position.x=Math.sin(t*.32)*.25;dust.position.y=.1*Math.sin(t*.48)
 if(state.stage===2)marker.set(gx,1.36,-4.15);else marker.copy(carry?switchGlow.position:fuse.position);marker.y+=.62;marker.project(camera)
 state.marker=marker;state.mouse=mouse;state.cursor=pointer
 }
 addEventListener('hashchange',()=>{if(location.hash==='#sahil'){if(!state.g)enterShore()}else if(state.g)location.reload()})
 if(location.hash==='#sahil')enterShore()
 let last=performance.now()
 function tick(now){
 let dt=clamp((now-last)*.001,0,.05);last=now
 if(modalOpen()){keys.clear();firing=false;state.stick=null;if(state.g&&!finished()&&!state.viewer)state.hold=true}
 if(!state.viewer){if(!state.hold&&!finished()){state.clock+=dt;move(dt)}render()}
 else if(!state.paused)state.vt+=dt
 hud.draw(state)
 requestAnimationFrame(tick)
 }
 move(0);render();$('load').remove()
 requestAnimationFrame(tick)
}
play().catch(err=>{console.error(err);$('load').textContent='WebGL 2 başlatılamadı. Donanım hızlandırmayı kontrol et.'})
