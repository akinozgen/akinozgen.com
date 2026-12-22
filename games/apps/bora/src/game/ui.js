import {hint} from './district.mjs'
import {view} from './bridge.ts'
import info from './animations.json'
const letters={'’':'04040000000000',',':'00000000000408',
A:'0e11111f111111',B:'1e11111e11111e',C:'0f10101010100f',D:'1e11111111111e',E:'1f10101e10101f',F:'1f10101e101010',G:'0f10101711110f',H:'1111111f111111',I:'0e04040404040e',J:'0702020212120c',K:'11121418141211',L:'1010101010101f',M:'111b1515111111',N:'11191915131311',O:'0e11111111110e',P:'1e11111e101010',Q:'0e11111115120d',R:'1e11111e141211',S:'0f10100e01011e',T:'1f040404040404',U:'1111111111110e',V:'11111111110a04',W:'11111115151b11',X:'11110a040a1111',Y:'11110a04040404',Z:'1f01020408101f',
0:'0e11131519110e',1:'040c040404040e',2:'0e11010204081f',3:'1e01010e01011e',4:'02060a121f0202',5:'1f10101e01011e',6:'0e10101e11110e',7:'1f010204080808',8:'0e11110e11110e',9:'0e11110f01010e','+':'0004041f040400','/':'01010204081010','-':'0000000e000000','.':'00000000000606',':':'00040400040400',' ':'00000000000000','|':'04040404040404'}
const actions=['BEKLEME','YÜRÜME','KOŞU','ÇÖMELME','SESSİZ ADIM','ZIPLAMA','ETKİLEŞİM','HASAR','FENERLE ARAMA']
const facing=['ÖN','ÖN SAĞ','SAĞ','ARKA SAĞ','ARKA','ARKA SOL','SOL','ÖN SOL']
const white='#fff3db',dim='#a0b6c3',gold='#ffce62',teal='#65ffda',red='#fe6253',night='#070c19',ink='rgba(6,10,21,.88)'
export function makeHud(canvas,atlas){
 const g=canvas.getContext('2d'),R=Math.round
 let w,h,clicks=[]
 function size(){h=canvas.height=Math.max(350,Math.round(630*view.h/view.w));w=canvas.width=Math.round(h*view.w/view.h);g.imageSmoothingEnabled=false}
 function rect(x,y,s,q,c){g.fillStyle=c;g.fillRect(R(x),R(y),R(s),R(q))}
 function print(str,x,y,c=white,k=1,align='left'){
 let n=(str.length*6-1)*k;if(align==='center')x-=n/2;if(align==='right')x-=n
 for(let ch of str){
 let eng=({Ü:'U',Ö:'O',İ:'I',Ç:'C',Ş:'S',Ğ:'G'})[ch]||ch
 let code=(letters[eng]||letters[' ']).match(/../g).map(v=>parseInt(v,16))
 if(ch==='Ü'||ch==='Ö')code[-2]=10;if(ch==='İ')code[-2]=4;if(ch==='Ç'||ch==='Ş'){code[7]=4;code[8]=8}if(ch==='Ğ')code[-2]=14
 for(let i=-2;i<=8;i++)for(let j=0;j<5;j++)if(code[i]&(16>>j))rect(x+j*k,y+i*k,k,k,c)
 x+=k*6
 }}
 function chip(x,y,key,title){
 let kw=key.length*6+6;rect(x,y,kw,13,'#344458');rect(x,y+12,kw,1,'#8596a4')
 print(key,x+3,y+3,white);print(title,x+kw+5,y+3,dim);return x+kw+title.length*6+18
 }
 function coast(s){
 const a=s.g,paused=s.hold,over=['won','lost'].includes(a.progress),win=a.progress==='won',rush=a.progress==='defend'
 function clock(t){return String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0')}
 function panel(x,y,b,d,col){rect(x,y,b,d,ink);rect(x,y,2,d,col)}
 function heart(x,y,full){const c=full?red:'#3c4056';rect(x+1,y,3,2,c);rect(x+6,y,3,2,c);rect(x,y+2,10,3,c);rect(x+1,y+5,8,1,c);rect(x+2,y+6,6,1,c);rect(x+3,y+7,4,1,c);rect(x+4,y+8,2,1,c);if(full)rect(x+1,y+1,2,2,'#ffb990')}
 function button(x,y,b,d,label,f,c=gold){
  rect(x,y,b,d,ink);rect(x,y+d-2,b,2,c);print(label,x+b/2,y+(d-7)/2,c,1,'center')
  clicks.push({x,y,w:b,h:d,f})
 }
 if(a.hit>0){let c='rgba(255,30,60,'+a.hit*1.55+')';rect(0,0,w,7,c);rect(0,h-7,w,7,c);rect(0,0,7,h,c);rect(w-7,0,7,h,c)}
 panel(10,10,163,56,teal)
 print('SON VAPUR',19,17,white,2)
 for(let i=0;i<5;i++)heart(19+i*13,39,i<a.hp)
 print('KEDİ '+a.count+'/3',110,40,gold)
 print(hint(a),19,54,teal)
 let mid=w*.5
 panel(mid-62,10,124,21,rush?red:gold)
 print(rush?'DAYAN    '+Math.ceil(a.remaining)+' SN':clock(a.t)+'   '+String(a.points).padStart(5,'0')+' P',mid,17,rush?red:gold,1,'center')
 if(a.combo>=2&&a.chain>0)print('X'+a.combo+' KOMBO',mid,37,gold,1,'center')
 // The map uses the same screen axes as movement.
 let rx=w-126,ry=10
 panel(rx,ry,115,72,'#546687')
 rect(rx+5,ry+4,106,7,'#154468');rect(rx+5,ry+30,106,5,a.tram.warning||a.tram.active?'#aa3939':'#3b4052')
 const mark=(p,c,size=4)=>{
  const x=rx+58+p.x*2.54,y=ry+32+p.z*2.02
  rect(x-size/2-1,y-size/2-1,size+2,size+2,night);rect(x-size/2,y-size/2,size,size,c)
 }
 mark(a.bell,a.count===3?gold:'#8bbbd5')
 if(!a.fish.taken)mark(a.fish,teal)
 if(!a.teaCD)mark(a.tea,'#ff8b50')
 for(let e of a.enemies)mark(e,red,2)
 for(let e of a.cats)if(!e.saved)mark(e,gold)
 for(let e of a.crystals)if(e.hp)mark(e,'#ef79ff')
 mark({x:a.px,z:a.pz},white,5)
 if(a.tram.active)mark(a.tram,red,5)
 print('SİMİT '+a.bag+'/10',rx+7,ry+59,gold)
 print(s.muted?'SESSİZ':'SES',rx+107,ry+59,dim,1,'right')
 clicks.push({x:rx,y:ry+48,w:115,h:26,f:'sound'})
 if(!rush&&a.pin&&!over){
  let x=R((a.pin.x+1)*w/2),y=R((1-a.pin.y)*h/2)
  let u=Math.min(w-19,Math.max(18,x)),v=Math.min(h-78,Math.max(u<174?83:u>rx-5?96:54,y))
  let ang=(x===u&&v===y)?Math.PI/2:Math.atan2(y-v,x-u)
  v+=Math.round(1.5*Math.sin(a.t*5))
  g.save();g.translate(u,v);g.rotate(ang)
  for(let i=0;i<6;i++){rect(i-4,-6+i,3,13-2*i,night);rect(i-4,-5+i,2,11-2*i,gold)}
  g.restore()
 }
 let r=13,b=h-61
 panel(r,b,155,23,gold)
 print('IŞIK',r+6,b+8,gold)
 for(let j=0;j<3;j++){rect(r+36+j*21,b+7,18,8,'#3d4354');rect(r+36+j*21,b+7,18*Math.min(1,Math.max(0,a.energy-j)),8,gold)}
 print('ATIL',r+102,b+8,teal)
 rect(r+131,b+7,19,8,'#294450');rect(r+131,b+7,19*(1-a.dashCD/1.35),8,teal)
 if(a.boost>0)print('HIZ +'+Math.ceil(a.boost),r+4,b-12,teal)
 if(a.tram.warning>0&&!over){
  rect(mid-76,50,152,19,'#801e39');print('TRAMVAY   '+Math.ceil(a.tram.warning)+' SN',mid,56,white,1,'center')
 }
 if(a.msg>0&&!over){
  let width=16+6*a.text.length
  rect(mid-width/2,h-96,width,20,ink);print(a.text,mid,h-89,white,1,'center')
 }
 if(a.near&&!over)button(mid-88,h-68,176,26,(s.touch?'':'E  ')+a.near.text,'use')
 if(s.touch){
  button(11,h-32,62,25,'DUR','pause',dim)
  button(w-102,h-64,90,49,'ATIL','dash',teal)
  if(s.stick){
   let t=s.stick,x=w*t.startX/view.w,y=h*t.startY/view.h
   g.strokeStyle=dim;g.lineWidth=2;g.beginPath();g.arc(x,y,32,0,Math.PI*2);g.stroke()
   rect(x+t.x*25-6,y+t.z*25-6,12,12,gold)
  }else print('SOLDA YÜRÜ    /    SAĞDA BASILI TUT',mid,h-24,white,1,'center')
 }else{
  rect(12,h-31,482,22,ink);let x=18
  for(let [k,v] of [['WASD','YÜRÜ'],['SHIFT','KOŞ'],['SOL TIK','IŞIK AT'],['SPACE','ATIL'],['E','KULLAN'],['M','SES']])x=chip(x,h-27,k,v)
  button(w-104,h-31,92,22,'ESC  DURAKLAT','pause',dim)
 }
 if(!paused&&!over)return
 clicks=[]
 rect(0,0,w,h,'rgba(4,8,21,.64)')
 let cx=w/2,cy=h/2
 panel(cx-183,cy-101,366,202,win?teal:paused?gold:red)
 print(paused?'MOLA':win?'SON VAPUR':'GECE ÇÖKTÜ',cx,cy-80,win?teal:paused?gold:red,3,'center')
 if(paused){
   for(let [i,line] of ['SARI NOKTALAR KEDİLERİ GÖSTERİR','BALIKÇI BATIDA / ÇAYCI GÜNEYDOĞUDA','FENERİ GÖLGELERE TUT VE IŞIK AT','MOR KRİSTALLERİ İKİŞER ATIŞLA KIR','KIRMIZI ÇİZGİDEN YANA ATIL'].entries())print(line,cx,cy-40+i*16,white,1,'center')
 }else{
   print(win?'POYRAZ, TARÇIN VE PAMUK GEMİDE':'KEDİLER SENİ RIHTIMDA BEKLİYOR',cx,cy-40,white,1,'center')
   print(a.count+'/3 KEDİ   '+a.kills+' GÖLGE   '+a.bag+'/10 SİMİT',cx,cy-21,dim,1,'center')
   print(a.points+' PUAN',cx,cy-2,gold,2,'center')
   print(clock(a.t)+'    REKOR '+a.best,cx,cy+25,teal,1,'center')
 }
 button(cx-105,cy+51,210,28,(s.touch?'':'E  ')+(paused?'DEVAM ET':'SAHİLİ TEKRAR OYNA'),paused?'pause':'use')
 if(over&&!s.touch)print('R  DEPOYA DÖN',cx,cy+87,dim,1,'center')
 }

 function draw(state){
 clicks=[];g.clearRect(0,0,w,h);const menu=state.hold||['won','lost'].includes(state.g?.progress)
 canvas.style.cursor=state.viewer?'pointer':menu?'default':'none'
 if(state.viewer){gallery(state);return}
 if(state.g)coast(state)
 else {
 let stage=state.stage,objective=['SİGORTAYI BUL','PANOYA TAK','RIHTIMA ÇIK'][stage]
 rect(11,11,147,40,ink);rect(11,11,2,40,stage===2?teal:red)
 print('DEPO 07',20,17,white,2);print(objective,21,38,stage===2?teal:gold)
 for(let i=0;i<3;i++)rect(133+i*6,21,4,9,i<=stage?(stage===2?teal:red):'#354558')
 rect(w-91,11,80,20,ink);print('F',w-84,18,gold);print('FENER',w-72,18)
 for(let i=0;i<3;i++)rect(w-36+i*6,17,4,8,state.lamp?teal:'#45485f')
 let p=state.marker,x=(p.x+1)*w/2,y=(1-p.y)*h/2
 if(stage<=2){
 y+=2*Math.sin(state.clock*4)
 let mx=Math.min(w-15,Math.max(15,x)),my=Math.min(h-45,Math.max(61,y))
 rect(mx-5,my-1,11,4,night);rect(mx-3,my+3,7,2,night)
 rect(mx-4,my,9,2,gold);rect(mx-2,my+2,5,2,gold);rect(mx,my+4,1,2,gold)
 }
 if(state.near){
 const s=stage===2?'E   KIYIYA ÇIK':stage?'E   SİGORTAYI TAK':'E   SİGORTAYI AL'
 rect(w/2-65,h-64,130,20,ink);print(state.touch?s.slice(4):s,w/2,h-57,gold,1,'center')
 }
 if(state.touch){
 rect(11,h-31,238,22,ink);print('SOLDA YÜRÜ   /   SAĞDA BAK',22,h-24,white)
 let pad=state.stick
 if(pad){
 let x=w*pad.startX/view.w,y=h*pad.startY/view.h
 g.strokeStyle=dim;g.lineWidth=2;g.beginPath();g.arc(x,y,31,0,Math.PI*2);g.stroke()
 rect(x+pad.x*26-6,y+pad.z*26-6,12,12,gold)
 }
 }else{
 g.fillStyle=ink;g.fillRect(11,h-31,402,22)
 let a=18
 for(let [key,title] of [['WASD','YÜRÜ'],['FARE','BAK'],['SHIFT','KOŞ'],['C','EĞİL'],['E','KULLAN'],['H','EFEKT']])a=chip(a,h-27,key,title)
 }
 rect(w-129,h-31,118,22,ink);chip(w-123,h-27,'V','ANİMASYONLAR')
 }
 if(state.mouse&&!menu&&!state.touch){
 let x=(state.cursor.x+1)*w/2,y=(1-state.cursor.y)*h/2
 for(let j of [-1,1]){
 rect(x+j*6-2,y-1,5,3,night);rect(x-1,y+j*6-2,3,5,night)
 rect(x+j*6-1,y,3,1,white);rect(x,y+j*6-1,1,3,white)}
 rect(x,y,1,1,gold)
 }
 }
 function hit(e){let x=(e.clientX-view.x)*w/view.w,y=(e.clientY-view.y)*h/view.h
 return clicks.find(c=>x>=c.x&&y>=c.y&&x<c.x+c.w&&y<c.y+c.h)?.f}
 function gallery(s){
 let cx=R(w/2),cy=R(h/2),x=cx-304,y=cy-165
 rect(0,0,w,h,'#090f1dec');rect(x,y,608,330,'#101a2b')
 rect(x,y,608,2,red);print('BORA',x+16,y+13,white,2);print('HAREKET ARŞİVİ',x+80,y+19,gold)
 print('V  /  KAPAT',x+590,y+18,teal,1,'right')
 clicks.push({x:x+500,y,w:108,h:33,f:()=>s.viewer=false})
 const clip=info.clips[info.actions[s.va]+'_'+info.directions[s.vd]]
 const i=Math.floor(s.vt*clip.fps)%8,F=clip.frames[i]
 for(let a=0;a<9;a++){
  let yy=y+44+a*25
  rect(x+13,yy,135,22,s.va===a?'#a22e3a':'#1d2c42')
  print(''+(a+1),x+20,yy+7,gold);print(actions[a],x+35,yy+7,white)
  clicks.push({x:x+13,y:yy,w:135,h:22,f:()=>{s.va=a;s.vt=0}})
 }
 rect(x+160,y+44,245,222,'#34445c')
 rect(x+170,y+228,224,1,'#61728b')
 g.drawImage(atlas,F.x,F.y,96,96,x+186,y+58,192,192)
 print(i+1+' / 8',x+171,y+56,white);print(clip.fps+' FPS',x+393,y+56,gold,1,'right')
 for(let j=0;j<8;j++){
 let yy=y+44+28*j
 rect(x+417,yy,175,25,s.vd===j?'#286460':'#1a293d')
 print(info.directions[j].toUpperCase(),x+430,yy+9,teal);print(facing[j],x+455,yy+9)
 clicks.push({x:x+417,y:yy,w:175,h:25,f:()=>s.vd=j})
 }
 let xx=x+13;xx=chip(xx,y+291,'1-9','HAREKET');xx=chip(xx,y+291,'SOL / SAĞ','YÖN');chip(xx,y+291,'SPACE',s.paused?'OYNAT':'DURAKLAT')
 clicks.push({x:x+160,y:y+44,w:245,h:222,f:()=>s.paused=!s.paused})
 print(s.paused?'DURAKLATILDI':'OYNATILIYOR',x+590,y+294,gold,1,'right')
 }
 return {draw,size,hit}
}
