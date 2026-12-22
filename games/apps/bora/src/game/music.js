// Synthesized in the browser after the first gesture.
export function makeAudio(){
 let context,vol,mute=false,last=0,beat=0
 function unlock(){
  try{
   if(!context){
    context=new AudioContext();vol=context.createGain();vol.gain.value=.32;vol.connect(context.destination)
   }
   if(context.state==='suspended')context.resume().catch(()=>{})
  }catch{}
 }
 function note(f,d,a=.12,w='triangle',delay=0,end=f){
  if(!context||!vol||mute)return
  let t=context.currentTime+delay,g=context.createGain(),o=context.createOscillator()
  g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(a,t+.012);g.gain.exponentialRampToValueAtTime(.001,t+d)
  o.type=w;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(end,t+d)
  o.connect(g);g.connect(vol);o.start(t);o.stop(t+d+.02)
 }
 function tune(list,v=.11,d=.09,w='triangle'){list.forEach((x,i)=>note(x,d*2,v,w,d*i))}
 function effect(name){
  switch(name){
  case 'flash':note(850,.18,.11,'sawtooth',0,92);note(1420,.14,.06,'triangle',0,330);break
  case 'dash':note(150,.22,.18,'triangle',0,660);break
  case 'cat':note(555,.21,.23,'triangle',0,882);note(866,.31,.21,'triangle',.17,523);break
  case 'horn':for(let i of [146.83,220,293.66])note(i,1.55,.19,'triangle');break
  case 'kill':tune([344,172,87],.14,.048,'square');break
  case 'pickup':tune([880,1318],.22,.07);break
  case 'tea':tune([523,659,784,1046]);break
  case 'shot':note(331,.37,.11,'sawtooth',0,160);break
  case 'crack':tune([820,1200,1780],.12,.05,'square');break
  case 'bell':for(let i of [0,.37,1.1,1.47,2.1]){note(1090,.5,.26,'sine',i);note(1640,.36,.15,'sine',i)}break
  case 'hit':note(203,.3,.2,'sawtooth',0,53);break
  case 'lose':tune([330,311,220,165,110],.24,.21);break
  case 'win':tune([440,554,659,880,659,740,831,880,1108,1318],.26,.15)
  }
 }
 function tick(t,rush){
  if(t<last&&last-t<1)return
  last=t+(rush?.146:.213)
  let bass=[110,82.41,98,73.42][(beat>>3)%4]
  if(beat%2===0)note(bass,.31,.14,'triangle',0,bass*.998)
  if(beat%4===0)note(108,.23,.27,'sine',0,36)
  if(beat%8===6||rush&&beat%4===2)note(422,.074,.03,'square',0,181)
  const melody=[1.5,0,2,2.25,0,2,0,1.5,2,0,1.25,1.5,0,1,1.25,0]
  let m=melody[beat%16]
  if(m)note(m*bass*2,.25,.048,'square')
  beat++
 }
 return {unlock,effect,tick,mute(){mute=!mute;if(vol)vol.gain.value=mute?0:.32;return mute}}
}
