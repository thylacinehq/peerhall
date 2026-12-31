// Sent here from the front address (first.js): show that address, not /about/. Relative addresses are pinned first.
{let front=0;try{front=sessionStorage.getItem('ph-front');sessionStorage.removeItem('ph-front')}catch{}
document.querySelectorAll('a[href^="../"]').forEach(a=>a.setAttribute('href',a.href));document.querySelectorAll('[data-s]').forEach(i=>i.dataset.s=new URL(i.dataset.s,location.href).href);document.documentElement.style.setProperty('--field',`url("${new URL(matchMedia('(max-width:600px)').matches?'img/field-s.webp':'img/field.webp',location.href).href}")`);
window.BASE_AT=location.href.replace(/[?#].*/,'').replace(/[^/]*$/,'');if(front&&/\/about\/$/.test(BASE_AT))history.replaceState(history.state,'',BASE_AT.replace(/about\/$/,'')+location.hash)}
const $=s=>document.querySelector(s),RM=matchMedia('(prefers-reduced-motion:reduce)').matches,cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),es=t=>t*t*t*(t*(6*t-15)+10),mix=(a,b,t)=>a+(b-a)*t,seg=(t,a,b)=>cl((t-a)/(b-a));
const mp=document.querySelectorAll('.mp'),way=$('#way'),stick=$('.stick'),page=$('#page'),glow=$('#page u'),chat=$('#chat'),slot=$('#chat i'),last=$('#chat .last'),cv=$('#field'),cx=cv.getContext('2d'),shade=$('#shade'),shW=$('#shW'),shT=$('#shT'),$$=q=>[...document.querySelectorAll(q)],three=$$('.gl h2 span'),flood=$('#flood'),FP=$('#flood p'),talk=$('.talk'),tlk=$('.tlk'),TK=[...tlk.children],fine=$('.fine'),INKG=$('#ink'),INK=$$('#ink path'),INT=$$('#ink text'),tree=$('#tree'),treeS=$('#tree svg'),best=$('#best'),beS=$('#best .ln'),beL=$$('#best li'),beT=beL.map(e=>[...e.querySelectorAll('.ty path')]),beC=$('#best em'),swp=[...$('.sw').children],cbt=$('#cb'),jn=$('#jn');
// p is the scroll, in screens. One row a scene: name, length, and what each older clock reads inside it. a runs the scatter, the filing and the climb; b the lesson; c the tree.
// To make a scene longer or shorter, change its row and nothing else. A clock waits between the scenes that use it.
const REEL=[
['scatter',.35,{a:[[0,0],[.12,.36],[.35,.95]]}],
['hunt',.85,{a:[[0,.95],[.65,2.5],[.85,3.36]]}],
['chat',.75,{a:[[0,3.36],[.35,4.206],[.75,5.693]]}],
['dark',.45,{a:[[0,5.693],[.45,7.1]]}],
['lands',.5,{a:[[0,7.1],[.5,8.5]]}],
['sorts',.75,{a:[[0,8.5],[.75,10.18]]}],
['ink',.42,{a:[[0,10.18],[.25,10.6]],c:[[0,9.91],[.42,11.106]]}],
['tree',.5,{c:[[0,11.106],[.28,12.03],[.5,12.47]]}],
['stuck',.8,{c:[[0,12.47],[.28,13.47]],b:[[.4,1.72],[.8,3.12]]}],
['lesson',1.45,{b:[[0,3.12],[.25,3.55],[.42,4.12],[.58,4.46],[.95,5.2],[1.15,5.56],[1.45,6.1]]}],
['check',.8,{b:[[0,6.1],[.27,6.86],[.5,7.26],[.8,7.95]]}],
['answers',1.05,{b:[[.1,14.7],[.35,15.1],[.45,15.5],[.8,16.36],[.93,16.74],[1.05,16.92]]}],
['you',.7,{c:[[0,20.87],[.4,21.67],[.6,22.19],[.7,22.4]]}],
['climb',.85,{a:[[0,20.3286],[.25,20.985],[.4,21.376],[.75,22.107],[.85,22.4]],c:[[0,22.62],[.17,23.17]]}],
['globe',.82,{a:[[0,22.4],[.5,23.7333],[.82,24.5]]}],
['next',.53,{a:[[0,24.5],[.3,25.1],[.53,25.7]]}]];
let LEN=0;const AT0={},TRK={a:[],b:[],c:[]};for(const[n,l,k]of REEL){AT0[n]=LEN;for(const c in k)for(const[o,v]of k[c])TRK[c].push([LEN+o,v,n]);LEN+=l}
const P_=(n,o)=>AT0[n]+o,clk=(c,p)=>{const T=TRK[c];if(p<=T[0][0])return T[0][1];let i=0;while(i<T.length-1&&p>=T[i+1][0])i++;const[a,b,n]=T[i],e=T[i+1];return!e||e[2]!==n?b:mix(b,e[1],(p-a)/(e[0]-a))};
// each line of the story: its scene, when it is on screen, and where a still version of it is taken, counted from the start of the scene
const SAY=[['s-scatter','scatter',-1,.143,0],['s-hunt','hunt',-.13,.7,.4],['s-chat-a','chat',-.01,.48,.38],['s-chat-b','chat',.515,.765,.72],['s-dark','dark',.08,.44,.4],['s-lands','lands',.09,.47,.43],['s-tree','tree',.1,.58,.38],['s-stuck','stuck',.18,.78,.35],['s-lesson-a','lesson',.08,.42,.4],['s-lesson-b','lesson',.5,.94,.92],['s-lesson-c','lesson',1.02,1.45,1.42],['s-check','check',.05,.79,.77],['s-you','you',.26,.68,.65],['s-climb','climb',.13,.84,.38],['s-globe','globe',.31,.81,.77],['s-next','next',.19,99,.53]].map(([q,n,a,b,m])=>({q,e:$('#'+q),a:P_(n,a),b:P_(n,b),m:P_(n,m)})),AT=Object.fromEntries(SAY.map(s=>[s.q,s])),SC={C:10.27,Q:12.47,F:20.87,G:22.87},XE=.38;
// t is the older clock that the desk, the chat, the wall and the climb run on. It waits while a new scene plays; nothing keyed to it is on screen at the jump
const CLK=[[0,0],[3.36,0],[7.1,4.2],[10.6,4.2],[10.6,7.55],[19.4,7.55],[20.4,8.25],[22.4,10.3],[24.4,11.5],[25.7,12.8]],toT=x=>{let i=CLK.length-2;while(i&&x<CLK[i][0])i--;const[a,b]=CLK[i],[c,d]=CLK[i+1];return a===c?d:mix(b,d,seg(x,a,c))};
const END=12.8,MA=8.5,ML=2.1,TILT=1.2,PH=1192/816,om=$('#om'),omS=$('#om svg'),omL=[...document.querySelectorAll('#om li li')],STOPS=[...SAY.map(s=>s.m),P_('sorts',.72),P_('stuck',.65),P_('answers',1)].sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>.01);
// the pieces. c: place at the start, h: height and side step in the search, p: place in the pile, o: where it is filed from
const roll=[...document.querySelectorAll('#roll li')],tw=$('#tw');
const BITS=[
 {a:'WhatsApp',m:'Nila',t:'21:14',s:'chemistry test is on Thursday 18 March at 10&nbsp;am',c:[.6,.3],r:-3,z:1,st:0,h:[.26,-.04],f:1,p:[-.62,-.44,-2],o:'#oa',q:[.38,.26]},
 {a:'Google Classroom',t:'Announcement, 9 March',s:'Chemistry test. Thursday 18 March, 10&nbsp;am',c:[.9,.225],r:4,z:.85,st:1,h:[.26,-.05],p:[.66,-.3,2],o:'#oc',q:[.72,.43]},
 {a:'Telegram',t:'4.2 MB PDF',s:'past paper, two years ago.pdf',c:[.585,.765],r:5,z:1,st:2,h:[.2,-.04],f:1,p:[-.7,.16,1],o:'#od',q:[.36,.94]},
 {a:'Photos',i:3,w:.21,t:'14 January, 11:20',c:[.925,.68],r:7,z:.75,st:4,h:[.26,-.04],q:[.84,.84]},
 {a:'Email',v:'C',n0:'Class rep',t:'to everyone, 2 March',at:1,s:'Unit 3 notes (final) (2).pdf',c:[.775,.86],r:-4,z:1,st:3,h:[.34,-.03],f:1,p:[.62,.42,-2]},
 {a:'WhatsApp',m:'Dev',t:'23:48',s:'does anyone have the lab sheet??',c:[.9,.405],r:-5,z:.9,st:.3,h:[.7,0],p:[-.5,.5,2]},
 {a:'Photos',i:7,w:.21,t:'8 February, 16:05',c:[.7,.565],r:-5,z:.95,st:4.25,h:[.78,0],q:[.2,.62]},
 {a:'Google Classroom',i:5,w:.14,s:'Worksheet 4',t:'Image',c:[.715,.1],r:-8,z:.55,st:1.4,h:[.74,0]},
 {a:'Telegram',u:'notes folder',s:'This link has stopped working',t:'19:02',c:[.97,.955],r:3,z:.8,st:2.4,h:[.5,0]},
 {a:'Telegram',m:'Tara',t:'08:31',s:'who has the timetable',c:[.52,.115],r:5,z:.6,st:2.05,h:[.8,0]},
 {a:'Email',v:'O',n0:'College office',t:'to all students',s:'Room change for Friday',c:[.59,.935],r:-2,z:.7,st:3.35,h:[.68,0],p:[.5,-.62,-1]},
 {a:'Photos',i:2,w:.15,t:'22 January, 10:47',c:[.99,.03],r:10,z:.55,st:3.75,h:[.48,0]}];
// what a piece looks like in the app it came from
const ico=d=>`<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`,DOWN='M12 4v13M6.5 11.5 12 17l5.5-5.5',BOARD='M4 5h16v11H4zM9 20h6M12 16v4',PBAR=['M12 15V4M8 7.5 12 3.5l4 4M5 12v8h14v-8','M12 20C5 15 3.5 11.500 3.500 9a4.200 4.200 0 0 1 8.500-1.500A4.200 4.200 0 0 1 20.500 9c0 2.500-1.500 6-8.500 11z','M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13'].map(ico).join('');
const pic=b=>`<u style="background-position:${b.i%6*20}% ${(b.i/6|0)*100/3}%"></u>`,CARD={
 'WhatsApp':b=>['bub app wa'+(b.m==='Dev'?' n2':''),`<b>${b.m}</b>${b.s}<small>${b.t}</small>`],
 'Telegram':b=>b.m?['bub app tg',`<b>${b.m}</b>${b.s}<small class="end">${b.t}</small>`]:b.u?['bub app tg',`<span class="url">${b.u}</span>${b.s}<small class="end">${b.t}</small>`]:['bub app tg file',`<span class="dl">${ico(DOWN)}</span><span><span class="nm">${b.s}</span><small>${b.t}</small></span>`],
 'Google Classroom':b=>b.w?['app pic2 gp',`<span class="cap">${b.s}<small>${b.t}</small></span>${pic(b)}`]:['bub app gc',`<span class="who2"><span class="av">${ico(BOARD)}</span><span>Chemistry<small>${b.t}</small></span></span>${b.s}`],
 'Email':b=>['bub app ml',`<span class="who2"><span class="av">${b.v}</span><span>${b.n0}<small>${b.t}</small></span></span>`+(b.at?`<span class="at"><em>PDF</em>${b.s}</span>`:`<span class="sj">${b.s}</span>`)],
 'Photos':b=>['app pic2',`<span class="cap">${b.t}</span>${pic(b)}<span class="bar">${PBAR}</span>`]};
BITS.forEach((b,i)=>{const[k,h]=CARD[b.a](b),e=b.e=document.createElement('div');e.className='bit'+(b.f?' fr':'')+(b.w?' t':'');e.style.setProperty('--i',i);e.setAttribute('aria-hidden','true');e.innerHTML=`<div><i>${b.a}</i><div class="${k}">${h}</div></div>`;if(b.o){const o=$(b.o);o.className=k;o.innerHTML=h}b.l=e.querySelector('i');b.n=e.querySelector('.app');stick.insertBefore(e,shade)});
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
// the wide view. Her page is 680 units across; every other page is 960 x 720. Pages make a class, classes a college, colleges a course.
let MINE=[],TOWN=[],SPR=[],LIT=[],mips,GLOW;
function college(own){const t=[];let c=0;for(let gy=-3;gy<=3;gy++)for(let gx=-3;gx<=3;gx++){let x0=gx*8900+(gy&1?4450:0),y0=gy*7700;if(gx||gy){x0+=(rnd()-.5)*2000;y0+=(rnd()-.5)*1800}
 if(own&&!gx&&!gy){const[a,b]=ph?[1,2]:[2,1];let n=0;for(let j=-b;j<=b;j++)for(let i=-a;i<=a;i++)if(i||j){t.push({x:i*1080+(rnd()-.5)*110,y:j*850+(i?0:Math.sign(j)*150)+(rnd()-.5)*90,i:(n*3+1)%14,r:(rnd()-.5)*.13,own:1});n++}continue}
 if(Math.hypot(x0,y0)>25500||(!own&&rnd()<.14))continue;c++;for(let j=0;j<2;j++)for(let i=-1;i<2;i++){if(rnd()<.1)continue;t.push({x:x0+i*2350+(rnd()-.5)*260,y:y0+(j-.5)*2500+(rnd()-.5)*240,i:((i+3)*5+(j+4)*11+c*3)%24,r:(rnd()-.5)*.14,k:2.2})}}
 for(const o of t)o.d=Math.hypot(o.x,o.y);return t}
{const q=62000;for(let gy=-44;gy<=9;gy++){const half=Math.min(60,12+Math.abs(gy)*1.25)|0;for(let gx=-half;gx<=half;gx++){const x=gx*q+(gy&1?q/2:0)+(rnd()-.5)*q*.55,y=gy*q*.86+(rnd()-.5)*q*.5,d=Math.hypot(x,y);if(d<54000)continue;const n=Math.sin(x/310000+1.3)+Math.sin(y/250000+.4)+Math.sin((x+y)/420000);if(d>210000&&rnd()>.62+n*.24)continue;TOWN.push({x,y,d,v:rnd()*3|0,k:d<140000?.92:.45+rnd()*.7,r:(rnd()-.5)*.5})}}TOWN.sort((a,b)=>a.y-b.y)}
// the globe: a page on every patch of land, and the places the lines land
const RAD=Math.PI/180,HOME=[77,12],ROW=[],GU=62000/(1.7*RAD),LAND=[];{const b=atob('AAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAQAAAAAAAAAAAOAAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAADAAAAAAA4AAAAAAAAAAAAAAAABgAAAAAA8AAAAAAAAAAAAAAACEAAAAAAAAB+AAAAAAAAAAAAAAAAAAAAAAAAAPABAAAAAAAAAAAAAAAAYAAAAAAAAPwBAAAAAAAAAAAAAOADAAAAAAAAAPgHAAAAAAAAAAAAAAA/AAAAAAAAAAD+AwAAAGAAAAAAAPDAPwAAAAAAAAAA/A8AAACADwAAAACAH/8BAAAAAAAAAMD/AQAAAPgBAAAAAPD/fwAAAAAAAAAA4P8BAAAA+AcAAAAA4P//AQAAAAAAAAAA/w8AAADgfwAAAAAA/v8/AAAAAAAAAADA/wMAAAD4HwgAAAAA//8fAAAAAAAAAADA/w8AAADwfzAAAAAA/v8fAAAAAAAAAAAA/v8BAACA/4MBAAAA4P//AAIAAAAAAAAAwP8/AAAA8P9gAAAAAMD/f4AAAAAAAAAAAOD/PwAAAPj/4QAAAAAA/z8AAAAAAAAAAADA//8AAADg/58HAAAAAPDfAQAAAAAAAAAAgP//DwAAAP7/YQAAAAAAfgwAAQAAAAAAAAD4//8BAADA/z8IAAAAAAAeAQAAAAAAAAAAAP7//wAAAOD/HwAAAAAAAIAAAAAAAAAAAAAA////AAAA4P8PAAAAAAAUAAwAAAAAAAAAAAD///8BAADg/w8AAAAAgB2gDQAAAAAAAAAAAP///wcAAMD/PwAAAAAgAAAfAAAAAAAAAAAA/P//DwAAAP//AAAAAMAAAnwEAAAAAAAAAADg//8/AAAA+P8PAAAAAMfN/SAAAAAAAAAAAAD//z8AAADg//8BAAAAON5AAAAAAAAAAAAAAOD/PwAAAAD+/x8AAACA8QEAAAAAAAAAAAAAAPz/AwAAAMD//wcAAAAMHwAAAAAAAAAAAAAAwP8/AAAAAP7/fwAAALDAAAAAAAAAAAAAAAAA/v8AAAA+/P//BwAAwAYMAAAAAAAAAAAAAADwfwAAAPz///8/AAABCAAGAAAAAAAAAAAAAOx/AAAA+P////8AgAIQAAgAAAAAAAAAAAAAht8AAAD4/////wCAAYABBAAAAAAAAAAAAAACAgAAAP7///8HAMAAyAEEAAAAAAAAAAAA4AEAAACA/////w0AcAD+wAAAAAAAAAAAAAB+AAAAAPD////fBwAH4A8EAAAAAAAAAAAAfgAAAAAA////f/4AfMAfIAAAAAAAAAAAAJ8BDAAAAP7//3/+A/jBXwAAAAAAAAAAAICPgQAAAAD///+f/wH+8S8AAAAAAAAAAADwAQ8AAADg////+3/wf/8PAAAAAAAAAACgDwAAAAAA////z//g////BAAAAAAAAABAP0AAAAAA/P//7x/+////AQAAAAAAAADoDxAAAAAA/////fn///8/AAAAAAAAAAD/gQAAAADw////8/////8AAAAAAAAAQP//AAAAAPD/+///////PwAAAAAAAAD4/z8AAAAA/h+B//////9DAAAAAAAA4P//AQAAAPgHAP//////wQEAAAAAAPz//wAAAADwAeD/////H2MAAAAAAOD//wMAAAAcEPmf////X4IAAAAAAPD//wMAAAAPaP/z////KxAAAAAAgP//PwAAADyw+8//////EAAAAADA//8fAAAAH/LA+f///x8CAAAAAPz//wUAAOD3w/v///9/BAAAAAD+//8FAAD4/3r+////DwAAAAD4///nAAD4////////DwAAAAD8/38IAAD/////////AAAAAP7//w8AgP///////y8AAADg/79/AADn//////8/AAAA8P/vHwDAyP////9/QAAQwP8PHwCAMP////8/MAAY/H/wAQAA8/////9BADz+PzgAAPD4/////wTw//9gYADw/v///38P/P8/GAcA9/////+//v+/x2HA/v/////7/3/OA8D79///P/8nNT4AX////49PPuYPcMD//wmAx/EDAPl/BwD24wcA8A8AgAwfAMJDAJD7AyAMAA==');let n=0;for(let la=-56;la<=78;la+=1.7){const k=Math.round(360*Math.cos(la*RAD)/1.7);ROW.push({n0:n,k});for(let i=0;i<k;i++,n++)if(b.charCodeAt(n>>3)>>(n&7)&1&&!(la<-40&&i/k>.6&&i/k<.75))LAND.push(spot(-180+(i+.5)*360/k,la,n))}}
function spot(lo,la,n=0){const c=Math.cos(la*RAD),s=Math.sin(la*RAD),d=Math.sin(HOME[1]*RAD)*s+Math.cos(HOME[1]*RAD)*c*Math.cos((lo-HOME[0])*RAD);return{lo:lo*RAD,c,s,i:n*7%24,n,a:Math.acos(cl(d,-1,1))}}
const DEST=[[88,25],[73,31],[101,15],[107,-6],[121,14],[116,38],[137,36],[90,52],[62,56],[52,33],[45,24],[35,39],[38,2],[31,-26],[8,9],[-5,32],[15,48],[0,51],[25,62],[134,-24],[146,-33],[47,-19],[-46,-15],[-75,41],[-100,38]].map(([a,b])=>spot(a,b));
const S0=Math.sin(16*RAD),C0=Math.cos(16*RAD),lon0=t=>mix(77,58,es(seg(t,10.4,11.9)))*RAD;
// one ground for the whole climb: each thing sits at an angle a and a direction (dx,dy = east, south) from her page
const HV=(()=>{const c=Math.cos(HOME[1]*RAD),s=Math.sin(HOME[1]*RAD);return{c,s}})();
for(const p of LAND){const d=p.lo-HOME[0]*RAD,sd=Math.sin(d),cd=Math.cos(d),e=p.c*sd,so=-(HV.c*p.s-HV.s*p.c*cd),q=Math.hypot(e,so)||1;p.dx=e/q;p.dy=so/q;
 const ee=cd,es_=-HV.s*sd;p.cb=0;const tx=-p.dy,ty=p.dx;p.sb=ee*tx+es_*ty;p.cb=(ee*p.dx+es_*p.dy)*Math.cos(p.a)+HV.c*sd*Math.sin(p.a)} // tile's own east, against the line out from home
{const at=new Map(LAND.map(p=>[p.n,p]));for(const c of TOWN){c.a=c.d/GU;c.dx=c.x/c.d;c.dy=c.y/c.d;const sa=Math.sin(c.a),ca=Math.cos(c.a),z=HV.s*ca-HV.c*c.dy*sa,la=Math.asin(z)/RAD,lo=HOME[0]+Math.atan2(c.dx*sa,HV.c*ca+HV.s*c.dy*sa)/RAD,j=Math.round((la+56)/1.7);c.on=j>=0&&j<ROW.length?at.get(ROW[j].n0+((Math.floor(((lo+180+360)%360)/360*ROW[j].k))%ROW[j].k)):null}}

function face(p,l0){const d=p.lo-l0,sl=Math.sin(d),kl=Math.cos(d);return{x:p.c*sl,y:S0*p.c*kl-C0*p.s,z:S0*p.s+C0*p.c*kl,sl,kl}}
// all the globe's pages in one draw. The plain loop in fieldAt takes over if WebGL2 is missing or lost
let GLB=null;function globeGL(){if(GLB)return;const c=document.createElement('canvas'),g=c.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});if(!g)return;try{
 const sh=(k,s)=>{const o=g.createShader(k);g.shaderSource(o,s);g.compileShader(o);return o},P=g.createProgram();
 g.attachShader(P,sh(g.VERTEX_SHADER,`#version 300 es
layout(location=0)in vec2 q;layout(location=1)in vec4 p;layout(location=2)in vec2 e;uniform vec3 E,S,N,K;uniform vec4 V,L;uniform vec3 M;uniform vec2 Z;out vec2 uv;out float al;
void main(){float c=K.x,Bc=K.y,iF=K.z,t=p.x*c,sn=sin(t),h=sin(t*.5),dr=2.*h*h,cs=1.-dr;vec3 D=E*p.y+S*p.z,T=S*p.y-E*p.z;float w=1.-(D.z*sn-N.z*dr)*Bc*iF,vis=D.z*sn+N.z*cs-iF*Bc*dr;
if(w<.12||vis<.02){gl_Position=vec4(2.,2.,2.,1.);al=0.;uv=q;return;}float f=1./w;vec2 o=V.xy+(D.xy*sn-N.xy*dr)*Bc*f,r=(D.xy*cs-N.xy*sn)*f,y=T.xy*f,l=(q-.5)*vec2(1.,.8)*V.z;
vec2 s=o+(r*e.x+y*e.y)*l.x+(y*e.x-r*e.y)*l.y;uv=(vec2(mod(p.w,6.),floor(p.w/6.))+mix(vec2(.01),vec2(.99),q))/vec2(6.,4.);
al=V.w*M.x*(1.-clamp((M.y*f-L.x)/(L.y-L.x),0.,1.))*mix(L.z,1.,clamp((L.w-p.x)*5.+.5,0.,1.))*clamp(.3+vis*1.1,0.,1.);gl_Position=vec4(s.x/Z.x*2.-1.,1.-s.y/Z.y*2.,0.,1.);}`));
 g.attachShader(P,sh(g.FRAGMENT_SHADER,`#version 300 es
precision mediump float;in vec2 uv;in float al;uniform sampler2D X;out vec4 o;void main(){o=texture(X,uv)*al;}`));g.linkProgram(P);if(!g.getProgramParameter(P,g.LINK_STATUS))return;g.useProgram(P);
 const buf=(l,n,d,v)=>{g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array(d),g.STATIC_DRAW);g.enableVertexAttribArray(l);g.vertexAttribPointer(l,n,g.FLOAT,false,0,0);g.vertexAttribDivisor(l,v)};
 buf(0,2,[0,0,1,0,0,1,1,1],0);buf(1,4,LAND.flatMap(p=>[p.a,p.dx,p.dy,p.i]),1);buf(2,2,LAND.flatMap(p=>[p.cb,p.sb]),1);
 g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);g.bindTexture(g.TEXTURE_2D,g.createTexture());g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,LIT[0]);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAX_LEVEL,2);g.generateMipmap(g.TEXTURE_2D);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
 g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);const U={};for(const n of 'ESNKVLMZ')U[n]=g.getUniformLocation(P,n);c.addEventListener('webglcontextlost',()=>GLB=0);
 GLB={c,draw(u){if(c.width!==cv.width||c.height!==cv.height){c.width=cv.width;c.height=cv.height}g.viewport(0,0,c.width,c.height);g.clear(g.COLOR_BUFFER_BIT);g.uniform2f(U.Z,W,H);for(const n in u)g['uniform'+u[n].length+'fv'](U[n],u[n]);g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,LAND.length)}};
 GLB.draw({V:[-9e3,0,1,0],K:[1,1,0],E:[1,0,0],S:[0,1,0],N:[0,0,1],L:[1,2,1,0],M:[0,0,0]});cx.drawImage(c,0,0,1,1)}catch{GLB=0}}
function shrink(src,w,h,n){const out=[src];let c=src;while(n--){w=w>>1||1;h=h>>1||1;const q=document.createElement('canvas');q.width=w;q.height=h;const g=q.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,w,h);out.push(q);c=q}return out}
function tile(g,x,y,i,r,k,m){const W=400>>m,H=300>>m;g.save();g.translate(x,y);g.rotate(r);g.drawImage(mips[m],i%6*W,(i/6|0)*H,W,H,-480*k,-360*k,960*k,720*k);g.restore()}
let mkS;const idle=window.requestIdleCallback?f=>requestIdleCallback(f,{timeout:1500}):f=>setTimeout(f,60),spr=v=>SPR[v]||mkS(v);
function sprites(){GLOW=document.createElement('canvas');GLOW.width=GLOW.height=128;{const g=GLOW.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'rgba(255,206,130,.55)');r.addColorStop(.35,'rgba(255,186,100,.2)');r.addColorStop(1,'rgba(255,170,80,0)');g.fillStyle=r;g.fillRect(0,0,128,128)}
 SPR=[];const L=[0,1,2].map(()=>college(false)),my=SPR;L.push(MINE);mkS=v=>{const c=document.createElement('canvas');c.width=c.height=1280;const g=c.getContext('2d');g.translate(640,640);g.scale(640/50150,640/50150);for(const t of L[v])tile(g,t.x,t.y,t.i,t.r,t.k||1,t.k?2:3);g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-atop';g.fillStyle='rgba(255,222,170,.2)';g.fillRect(0,0,1280,1280);g.globalCompositeOperation='lighter';g.globalAlpha=.35;g.drawImage(c,0,0);g.globalAlpha=v===3?.75:.5;g.globalCompositeOperation='destination-over';g.drawImage(GLOW,0,0,1280,1280);return my[v]=shrink(c,1280,1280,7)};const go=v=>v<4&&idle(()=>{if(SPR===my){my[v]||mkS(v);go(v+1)}});go(0)}
const blank=document.createElement('div');blank.className='abs ph';blank.id='blank';blank.style.cssText='width:720px;height:1052px';blank.innerHTML='<img alt="" decoding="async" data-s="'+BASE_AT+'img/blank.webp">';blank.setAttribute('aria-hidden','true');stick.insertBefore(blank,shade);
const far=new Image();far.onload=()=>{const c=document.createElement('canvas');c.width=2400;c.height=1200;c.getContext('2d').drawImage(far,0,0,2400,1200); // decoded now, so the wall does not stall mid-scroll
 mips=shrink(c,2400,1200,5);LIT=mips.slice(2,5).map(a=>{const q=document.createElement('canvas');q.width=a.width;q.height=a.height;const g=q.getContext('2d');g.drawImage(a,0,0);g.globalCompositeOperation='source-atop';g.fillStyle='rgba(255,222,170,.22)';g.fillRect(0,0,q.width,q.height);g.globalCompositeOperation='lighter';g.globalAlpha=.3;g.drawImage(a,0,0);return q});sprites();treePics();idle(globeGL);cur=-1;read();raf||=requestAnimationFrame(loop)};

let fine_=1,late=0,tick=0,NR,gR,W,H,ph,was,R,D,K,C,T,WALL=[],HERS,span,dpr,cur=-1,goal=0,raf=0;
const rect=(x,y,w,rot=0,rx=0,ry=0)=>({x,y,w,rot,rx,ry});
function quad(r,co=1){const c=Math.cos(r.rot*Math.PI/180),s=Math.sin(r.rot*Math.PI/180),a=r.rx*Math.PI/180,b=r.ry*Math.PI/180,d=r.w*2.6;return[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([u,v])=>{let x=u*r.w,y=v*r.w*PH;[x,y]=[x*c-y*s,x*s+y*c];const z=x*Math.sin(b)+y*Math.sin(a),k=d/(d+z);return[r.x+x*Math.cos(b)*k,r.y+y*Math.cos(a)*k*co]})}
function mat(q,w,h){const[[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q,a1=x1-x2,a2=x3-x2,a3=x0-x1+x2-x3,b1=y1-y2,b2=y3-y2,b3=y0-y1+y2-y3,t=a1*b2-a2*b1,g=(a3*b2-a2*b3)/t,k=(a1*b3-a3*b1)/t;return`matrix3d(${[(x1-x0+g*x1)/w,(y1-y0+g*y1)/w,0,g/w,(x3-x0+k*x3)/h,(y3-y0+k*y3)/h,0,k/h,0,0,1,0,x0,y0,0,1].join()})`}
function build(){W=innerWidth;H=stick.clientHeight;ph=W<=H;R=parseFloat(getComputedStyle(document.documentElement).fontSize);way.style.height=(LEN*(ph?.79:1)+1)*100+'vh';span=way.offsetHeight-H;dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(3.4e6/(W*H)))*fine_;cv.width=W*dpr;cv.height=H*dpr;
 if(ph!==was){was=ph;seed=11;MINE=college(true);if(mips)sprites()}
 for(const s of SAY)s.top=s.e.offsetTop;const pad=SAY[0].e.offsetLeft,head=4.6*R,top=i=>AT[i].top,zone=i=>{const t=top(i);return{y:(head+t-1.2*R)/2,h:t-1.2*R-head}};
 // the chat, with her page as the first message
 const fx=ph?W/2:W*.7,cw=ph?Math.min(W-2*pad,30*R):Math.min(W*.44,37*R),sw=ph?Math.min(cw*.62,(zone('s-chat-a').h-6*R)/PH):H*.56/PH;chat.style.setProperty('--cw',cw+'px');chat.style.setProperty('--sw',sw+'px');
 const sx=slot.offsetLeft+sw/2,sy=slot.offsetTop+slot.offsetHeight/2,ly=last.offsetTop+last.offsetHeight/2;C={x:fx-cw/2,sx:fx-cw/2+sx,sy,sw,y0:(ph?zone('s-chat-a').y-.5*R:H*.5)-sy,y1:(ph?top('s-chat-b')-3.4*R-last.offsetHeight/2:H*.6)-ly,h:chat.offsetHeight};
 // the wall that goes dark
 {const cols=ph?3:5,vh=ph?top('s-dark')+R:H,rows=ph?Math.max(3,Math.min(5,Math.round(vh/(W/3*.86)))):3,w=W/cols,h=vh/rows,me=ph?cols*(rows>>1)+1:8;seed=31;WALL=[];let n=0;for(let i=0;i<cols*rows;i++){const c=i%cols,r=i/cols|0,x=(c+.5)*w,y=(r+.5)*h;if(i===me){HERS=rect(x,y,Math.min(h*1.12/PH,w*.86),-3);continue}if(n>13)break;WALL.push({i:[0,1,2,3,7,5,6,4,8,13,10,11,12,9][n++],x:x+(rnd()-.5)*w*.16,y:y+(rnd()-.5)*h*.16,k:Math.max(w,h/.75)*(1.08+rnd()*.14)/960,r:(rnd()-.5)*.2,z:.6+rnd()*.8,o:rnd()})}
  WALL.map((o,i)=>[o,i]).sort((a,b)=>a[0].o-b[0].o).forEach(([o],i)=>o.o=i/(WALL.length-1))}
 const full=ph?Math.min(W*.78,zone('s-stuck').h*.98/PH):Math.min(W*.36,H*.8/PH);
 const uC=ph?Math.min(W*1.04/3240,zone('s-climb').h*1.06/4400):Math.min(W*.98/5400,H*.7/2650),yC=ph?zone('s-climb').y:H*.635,uF=Math.max(W*.15,H*(ph?.13:.17))/50000,xF=ph?W*.5:W*.54,yF=ph?top('s-globe')*.72:H*.76,we=ph?Math.min(W*.6,zone('s-next').h/PH):Math.min(W*.3,H*.8/PH),xe=(ph?W*.4:W*.63)+we*1.05,ye=ph?zone('s-next').y:H*.52;
 gR=ph?Math.min(W*.43,(top('s-globe')-head)*.44):Math.min(H*.41,W*.25);const gx=ph?W/2:W*.725,gy=ph?(head+top('s-globe')-1.5*R)/2:H*.53,me=spot(...HOME),ball=t=>{const o=face(me,lon0(t));return rect(gx+o.x*gR,gy+o.y*gR,gR/GU*680)};
 NR=uF*2.35;
 stopBuild();treeBuild(ph?(z=>z[0].h<z[1].h?z[0]:z[1])([zone('s-tree'),zone('s-you')]):null);
 {const z=zone('s-stuck'),w=ph?W*.86:full*.9;FP.style.width=w+'px';FP.style.left=(ph?W/2:W*.7)-w/2+'px';flood.style.height=ph?z.y+z.h/2+.4*R+'px':'';FY=[ph?z.y+z.h/2:H,-FP.offsetHeight];const h=talk.clientHeight;TKY=TK.map(e=>Math.min(0,h-e.offsetTop-e.offsetHeight-2));if(!ph)TKY.fill(0)}
 sceneBuild({pad,head,top,zone,fx,full});
 // the camera on her page in the middle of the story: where, from tree to tree. Each row is a scene, a moment in it, the place, and 1 if it eases there
 const ZW=ph?Math.min(W*1.28,H*.8):Math.min(W*.74,H*1.3),F=full,aim=(q,px,py,w,rot=0,ry=0)=>{const r=rect(0,0,w,rot,0,ph?0:ry),[x,y]=pp(r,px,py);r.x=(ph?W/2:W*.7)-x;r.y=(ph?zone(q).y:H*.52)-y;return r},PG=ph?aim('s-stuck',400,620,W*1.02,.3):aim('s-stuck',408,606,F*1.03,.8),T1=aim('s-lesson-a',ph?320:330,470,ZW*(ph?1:1.12),-1,-7),Y1=treeAt(1),Y2=treeAt(1.04);if(!ph){Y1.x+=W*.03;Y2.x-=W*.03}
 KM=[['tree',.28,treeAt(1)],['tree',.5,treeAt(.965)],['stuck',.28,PG,1],['stuck',.8,PG],['lesson',.25,T1,1],['lesson',.42,T1],['lesson',.58,aim('s-lesson-b',370,560,ZW,-.6,-4),1],['lesson',.95,aim('s-lesson-b',374,570,ZW*1.03,-.6,-3)],['lesson',1.15,aim('s-lesson-c',ph?446:455,ph?800:870,ZW*(ph?1.2:1.12),-.5),1],['check',.27,aim('s-lesson-c',ph?446:450,ph?806:885,ZW*(ph?1.21:1.15),-.5,2)],['check',.5,aim('s-check',ph?340:330,480,ZW*1.1,-1,-4),1],['check',.8,aim('s-check',ph?340:330,484,ZW*1.12,-1,-3)],['answers',.35,BS,1],['answers',1.05,BS],['you',.32,Y1,1],['you',.7,Y2]].map(([n,o,r,e])=>[P_(n,o),r,e]);
 K=[[8.2,KM.at(-1)[1]],[8.85,rect(W*.5,yC,680*uC),1],[9.25,rect(W*.5,yC,660*uC)],[10,rect(xF,yF,680*uF*2.1),1],[10.3,rect(xF,yF,680*uF*1.98)],[11.1,ball(11.1),2],[11.6,ball(11.6)],[12.2,rect(xe,ye,we,1),1],[END,rect(xe,ye,we*1.01,1)]];
 cur=-1;read();if(!raf)raf=requestAnimationFrame(loop)}
let KM,FY,TKY,BS,BP,BH;
let OS,OP,SPN,TA;function stopBuild(){for(const e of $$('#om :is(.hd,.bub,li,.tk),#best :is(.hd,.think,li)'))e.style.transform='';const B=stick.getBoundingClientRect(),M=omS.parentNode.getBoundingClientRect(),bx=e=>{const r=e.getBoundingClientRect();return{l:r.left-M.left,r:r.right-M.left,t:r.top-M.top,b:r.bottom-M.top,y:r.top+r.height/2-M.top}};
 {const o=$('#ob').getBoundingClientRect();OS=rect(o.left-B.left+o.width/2,o.top-B.top+o.height/2,o.width,-3)}
 for(const b of BITS)if(b.o){const r=$(b.o).getBoundingClientRect();b.n.style.width=r.width+'px';b.n.style.maxWidth='none';b.O=[r.left-B.left+r.width/2,r.top-B.top+r.height/2]}
 const lk=[];omL.forEach((l,i)=>l.dataset.f.split(' ').forEach((f,j)=>lk.push({i,j,f:bx($('#'+f)),l:bx(l),id:f})));
 const spine=ph?'':[...document.querySelectorAll('#om .tr>li')].map(g=>{const k=bx(g.querySelector('.tk')),rows=[...g.querySelectorAll('li')].map(bx),x=k.l+.35*R;return`<path class="sp" pathLength="1" d="M${x} ${k.b+.1*R}V${rows.at(-1).y}"/>`}).join('');
 omS.innerHTML=spine+lk.map(({i,j,f,l,id})=>{if(ph){const n=i>1,X=n?l.r+4:l.l-6,x=n?M.width-(i===3?.25:.95)*R:(i===0?.95:j?.6:.25)*R,y=f.y+(i===1&&!j?.5*R:0),q=.6*R,d=n?-1:1,s=n?(id==='ob'?f.r+5:Math.min(f.r+5,M.width*.62)):f.l-5;
   if(id==='od'){const yy=f.b+.45*R;return`<path pathLength="1" d="M${f.l+2*R} ${f.b+4}Q${f.l+2*R} ${yy} ${f.l+2.6*R} ${yy}H${x-q}Q${x} ${yy} ${x} ${yy+q}V${l.y-q}Q${x} ${l.y} ${x-q} ${l.y}H${X}"/>`}
   return`<path pathLength="1" d="M${s} ${y}H${x+d*q}Q${x} ${y} ${x} ${y+q}V${l.y-q}Q${x} ${l.y} ${x+d*q} ${l.y}H${X}"/>`}
  const x=f.r+.7*R,y=f.y+(i===1&&!j?.7*R:0),X=l.l-.8*R,h=(x+X)/2;return`<path pathLength="1" d="M${x} ${y}C${h} ${y} ${h} ${l.y} ${X} ${l.y}"/>`}).join('');
 SPN=[...omS.querySelectorAll('.sp')];OP=[...omS.querySelectorAll('path:not(.sp)')];lk.forEach((k,n)=>OP[n].row=k.i);
 // the topic word leaves its row and becomes the middle of the tree
 {const a=$('#tr').getBoundingClientRect();TA=[a.left-B.left,a.top-B.top,1];tw.style.fontSize=getComputedStyle($('#tr')).fontSize}bestBuild(B)}
const RT=[.34,.43,.53,.63];
function stopAt(x){const m=seg(x,MA,MA+ML),out=1-seg(m,.83,.9),on=m>0&&m<1;op(om,on?out:0);if(on){const a=(e,p,x,y)=>{e.style.opacity=p;e.style.transform=`translate3d(${x*(1-p)}px,${y*(1-p)}px,0)`};
  a(om.firstChild,es(ph?seg(m,.17,.28):seg(m,.05,.17)),0,1.6*R);document.querySelectorAll('#om .tk').forEach((e,i)=>a(e,es(seg(m,.18+i*.05,.3+i*.05)),0,.8*R));
  SPN.forEach((e,i)=>e.style.strokeDashoffset=1-es(seg(m,.22+i*.05,.36+i*.05)));
  omL.forEach((e,i)=>a(e,es(seg(m,RT[i],RT[i]+.09)),W*.03,0));OP.forEach((e,i)=>{const s=RT[e.row]-.09;e.style.strokeDashoffset=1-es(seg(m,s,s+.13));e.style.opacity=m>s?1:0});
  const h=es(seg(m,.68,.76));$('#tr').style.color=h?`color-mix(in oklab,var(--teal) ${h*100}%,var(--ink))`:'';$('#tr').style.visibility=m>.8?'hidden':''}
}
// a flat page needs no perspective, and the browser keeps it sharp
const flat=r=>{const s=r.w/816,c=Math.cos(r.rot*RAD)*s,n=Math.sin(r.rot*RAD)*s;return`matrix(${c},${n},${-n},${c},${r.x-408*c+596*n},${r.y-408*n-596*c})`};
let Z;function sceneBuild({zone}){const s=ph,X=s?W/2:W*.72,l=zone('s-lands'),h=zone('s-scatter'),pw=s?Math.min(W*.42,l.h*.6/PH):Math.min(W*.22,H*.5/PH),PILE=rect(X,s?l.y:H*.55,pw,-1);
 Z={PILE,pw,z1:zone('s-hunt'),z0:h,};
 Z.KX=[[7.1,HERS],[7.62,HERS],[8.12,PILE,1],[8.5,PILE],[9.1,OS,1],[10.18,OS]];
 const B=stick.getBoundingClientRect();Z.F=omL.map(l=>{const b=l.getBoundingClientRect();return[b.left-B.left+R,b.top-B.top+b.height/2]})}
const lerp=(a,b,u,v=u,w=mix(a.w,b.w,u))=>({x:mix(a.x,b.x,v),y:mix(a.y,b.y,v),w,rot:mix(a.rot,b.rot,u),rx:mix(a.rx,b.rx,u),ry:mix(a.ry,b.ry,u)});
function at(t,K){let i=0;while(i<K.length-1&&t>K[i+1][0])i++;const[ta,a]=K[i],[tb,b,e]=K[Math.min(i+1,K.length-1)];if(ta===tb||t<=ta)return a;let u=seg(t,ta,tb);if(e===2)u=zo(u);else if(e)u=es(u);const w=Math.exp(mix(Math.log(a.w),Math.log(b.w),u)),z=b.w/a.w,v=z>1.5||z<.66?(w-a.w)/(b.w-a.w):u;return lerp(a,b,u,e===2?es(u):v,w)}
// speed up for a fifth, hold one speed, slow down for the last two fifths
const zo=u=>{const a=.22,b=.4,v=1/(1-a/2-b/2);return u<a?v*u*u/2/a:u<1-b?v*(u-a/2):1-v*(1-u)*(1-u)/2/b};
const op=(e,o)=>{e.style.opacity=o;e.style.visibility=o<.01?'hidden':'visible'};
let loaded=0;function rest(){if(loaded)return;loaded=1;document.querySelectorAll('[data-s]').forEach(i=>{i.src=i.dataset.s});far.src=matchMedia('(max-width:600px)').matches?BASE_AT+'img/field-s.webp':BASE_AT+'img/field.webp'}
const chatY=t=>mix(C.y0,C.y1,1-Math.pow(1-seg(t,1.1,2.5),1.2))-es(seg(t,2.62,3.2))*H*1.05;
const rise=t=>es(seg(t,2.62,3.3));
stick.classList.add('in');setTimeout(()=>stick.classList.remove('in'),2200);
let bitsOn;function bitsAt(x){const early=x<3.7,late=x>7.2&&x<10.55;stick.classList.toggle('on',early);if(bitsOn!==(early||late)){bitsOn=early||late;for(const b of BITS){b.e.style.visibility='hidden';b.e.style.display=bitsOn?'':'none'}}if(!bitsOn)return;
 const k=es(seg(x,.36,1.02)),S=4*seg(x,.95,2.5),zo=Z.z1;
 BITS.forEach((b,i)=>{let X,Y,r,s,o,d=0;if(early){if(ph&&!b.q&&x<.9&&k<.01){b.e.style.visibility='hidden';return}const c=ph?b.q||[1.5,b.c[1]]:b.c,hx=ph?c[0]*W:c[0]*W,hy=ph?Z.z0.y+(c[1]-.5)*Z.z0.h*1.04:c[1]*H,g=ph?.9:.52,sx=(ph?W*.42:W*.72)+(b.st-S)*W*g*(.7+.3*b.z)+b.h[1]*W,sy=ph?zo.y+(b.h[0]-.5)*zo.h*1.15:b.h[0]*H;X=mix(hx,sx,k);Y=mix(hy,sy,k);r=mix(b.r,b.r*.5,k);s=mix(1,ph?1.05:1.34,k);d=(.5-.5*b.z)*(1-k);o=mix(!ph&&(W/H>1.9&&[5,7,9,10].includes(i)||H<480&&(i===4||i===8))?0:1,1,k)*(1-seg(x,3.4,3.65));Y-=es(seg(x,2.42,3.7))*H*1.25}
  else{if(!b.p){b.e.style.visibility='hidden';return}const j=[0,1,2,0,3,4,0,0,0,0,5][i],u=es(seg(x,7.28+j*.07,7.86+j*.05)),pw=Z.pw,P=Z.PILE,q=1-u,ox=P.x+b.p[0]*pw,oy=P.y+b.p[1]*pw;X=ox+Math.sin(x*9+i)*q*W*.02;Y=mix(-H*.2-j*H*.05,oy,u);r=b.p[2]+Math.sin(x*7+i*2)*q*7;s=ph?.86:1;o=1;
   if(b.O){const v=es(seg(x,8.5+j*.08,8.95+j*.08));X=mix(X,b.O[0],v);Y=mix(Y,b.O[1],v);r=mix(r,0,v);s=mix(s,1,v);o=1-seg(x,MA+ML*.83,MA+ML*.9)}else o=1-seg(x,8.46,8.62)}
  b.e.style.zIndex=late?(x>8.8?7:2):'';b.l.style.display=late?'none':'';if(b.w)b.n.style.width=b.w*(ph?2:1)*W+'px';
  if(b.d!==d){b.d=d;b.n.style.setProperty('--d',d);b.l.style.opacity=1-d}b.e.style.opacity=o;b.e.style.visibility=o<.01||X<-W*.4||X>W*1.5?'hidden':'visible';b.e.style.transform=`translate3d(${X}px,${Y}px,0) translate(-50%,-50%) rotate(${r}deg) scale(${s})`})}
function pp(r,px,py){const c=Math.cos(r.rot*Math.PI/180),s=Math.sin(r.rot*Math.PI/180),a=r.rx*Math.PI/180,b=r.ry*Math.PI/180,d=r.w*2.6,u=(px/816-.5)*r.w,v=(py/1192-.5)*r.w*PH,x=u*c-v*s,y=u*s+v*c,k=d/(d+x*Math.sin(b)+y*Math.sin(a));return[r.x+x*Math.cos(b)*k,r.y+y*Math.cos(a)*k]}
// ideas around hers. x and y are in tree units; port says which side of the word its thread arrives at
const ND=[['Precipitation',0,0],['Reactions',.03,-.93,'b'],['Solutions',-.6,-.6,'b'],['Solubility',.66,-.58,'b'],['Density',.82,.2,'l'],['Filtering',.6,.76,'l'],['Water',-.66,.5,'t']],FAR=[['Quadratics',1.0,-.98,[2,10,20]],['Bird migration',.02,.84,[0,7,14]],['Linear equations',-.86,.84,[1,5,8]]];
ND.forEach(([n],i)=>{const b=document.createElement('b');b.textContent=n;if(!i)b.className='c';tree.append(b)});FAR.forEach(f=>{const b=document.createElement('b');b.className='f';b.textContent=f[0];f.e=[b];tree.append(b);for(const i of f[3]){const c=document.createElement('canvas');c.width=240;c.height=180;c.dataset.i=i;f.e.push(c);tree.append(c)}});
const TWD=[...tree.querySelectorAll('b')];
function treePics(){for(const c of tree.querySelectorAll('canvas')){const i=+c.dataset.i;c.getContext('2d').drawImage(mips[1],i%6*200,(i/6|0)*150,200,150,0,0,240,180);const g=c.getContext('2d');g.fillStyle='rgba(14,13,11,.52)';g.fillRect(0,0,240,180)}}
function treeBuild(z){const x=ph?W/2:W*.695,ux=ph?Math.min(W*.4,z.h*.6):Math.min(W*.27,H*.5),uy=ph?z.h*.46:H*.385,y=ph?z.y-.02*z.h:H*.51,b=ND.map((n,i)=>({x:n[1]*ux,y:n[2]*uy,w:TWD[i].offsetWidth/2,h:TWD[i].offsetHeight/2})),w=ph?uy*.32:uy*.38,o=b[0],pw=.45*R;
 if(!ph)for(const q of b)q.x=Math.min(q.x,W-x-3*R-q.w);else for(const q of b)q.x=cl(q.x,q.w+.8*R-x,W-x-q.w-.8*R);
 TR={x,y,w,py:o.h+w*PH/2+.7*R,b};tree.style.setProperty('--tw',Math.max(1.6,R*.15)+'px');
 b.forEach((q,i)=>{TWD[i].style.transform=`translate(-50%,-50%) translate(${q.x}px,${q.y}px)`});
 const P=[],end=b.map((q,i)=>{const s=ph&&(i===4||i===5)?'t':ND[i][3];return s==='b'?[q.x-(i===3?q.w*.45:i===2?-q.w*.3:0),q.y+q.h+.75*R]:s==='l'?[q.x-q.w-.95*R,q.y+.05*R]:s==='t'?[q.x,q.y-q.h-.75*R]:0}),st=[0,[o.w*.08,-o.h-pw],[-o.w*.55,-o.h-pw],[o.w*.6,-o.h-pw],[o.w+pw*1.4,o.h*.1],[o.w*.72,o.h+pw],[-o.w*.72,o.h+pw]];
 for(let i=1;i<7;i++){const[a,c]=st[i],[e,f]=end[i];P.push(i===4&&ph?`M${a} ${c}C${mix(a,e,.7)} ${c} ${e} ${mix(c,f,.3)} ${e} ${f}`:i===4?`M${a} ${c}C${mix(a,e,.55)} ${c} ${mix(a,e,.45)} ${f} ${e} ${f}`:i===5&&!ph?`M${a} ${c}C${a} ${mix(c,f,.75)} ${mix(a,e,.3)} ${f} ${e} ${f}`:`M${a} ${c}C${a} ${mix(c,f,.55)} ${e} ${mix(c,f,.45)} ${e} ${f}`)}
 const X=[[b[6].x-b[6].w*.5,end[6][1],b[2].x-b[2].w*.5,b[2].y+b[2].h+.6*R],[b[3].x+b[3].w*.4,b[3].y+b[3].h+.6*R,b[4].x+b[4].w*.1,b[4].y-b[4].h-.6*R],[b[4].x+b[4].w*.1,b[4].y+b[4].h+.6*R,b[5].x+b[5].w*.4,b[5].y-b[5].h-.6*R]].map(([a,c,e,f])=>`M${a} ${c}C${a-ux*.09*Math.sign(x)*(a<0?1:-1)} ${mix(c,f,.4)} ${e-ux*.09*(a<0?1:-1)} ${mix(c,f,.6)} ${e} ${f}`);
 const SH=[[1,-.5,-1,.2],[1,.6,-1,.16],[1,1,-.2,.2],[2,-.2,-1,.2],[2,-.9,-.7,.18],[3,.2,-1,.13],[3,-.8,-.9,.2],[4,1,-.35,.15],[4,1,.3,.17],[5,1,.4,.22],[5,.5,1,.18],[5,-.3,1,.16],[6,-.9,.5,.2],[6,-.3,1,.2],[6,.5,.9,.17]].map(([i,dx,dy,l])=>{const q=b[i],a=q.x+(Math.abs(dy)>.65?dx*q.w*.6:Math.sign(dx)*(q.w+.5*R)),c=q.y+(Math.abs(dy)>.65?Math.sign(dy)*(q.h+.45*R):dy*q.h),n=l*uy;return`M${a} ${c}q${dx*n*.2} ${dy*n*.7} ${dx*n} ${dy*n}`});
 treeS.innerHTML=X.map(d=>`<path class="q" pathLength="1" d="${d}"/>`).join('')+P.map(d=>`<path pathLength="1" d="${d}"/>`).join('')+SH.map(d=>`<path class="q s" pathLength="1" d="${d}"/>`).join('')+`<path class="w" pathLength="1" d="${P[2]}"/>`+end.slice(1).map((e,i)=>i===2?`<circle id="rg" pathLength="1" cx="${e[0]}" cy="${e[1]-.05*R}" r="${.6*R}" transform="rotate(100 ${e[0]} ${e[1]-.05*R})"/>`:`<circle class="nd" cx="${e[0]}" cy="${e[1]}" r="${.26*R}"/>`).join('');
 const c=[...treeS.children];TR.S=c.splice(9,SH.length);TR.X=c.slice(0,3);TR.P=c.slice(3,9);TR.go=c[9];TR.N=[c[10],c[11],0,c[13],c[14],c[15]];TR.rg=c[12];
 FAR.forEach((f,i)=>{const cw=Math.min(ux*.21,6.5*R),X=cl(f[1]*ux,W*.43-x+cw,W-x-cw*1.5),Y=f[2]*uy;f.e.forEach((e,j)=>{e.hidden=ph||H<480;if(!j)return void(e.style.transform=`translate(-50%,-50%) translate(${X}px,${Y}px)`);e.style.width=cw+'px';const[a,b,r]=[[-.68,.52,-7],[.55,.55,5],[-.06,.68,-2]][j-1];e.style.transform=`translate(${X+a*cw-cw/2}px,${Y+b*cw-cw*.28}px) rotate(${r}deg)`})})}
const treeAt=k=>rect(TR.x,TR.y+TR.py*k,TR.w*k);
// the camera is close when her page arrives, and backs away as the tree grows
const pull=m=>Math.exp(Math.log(2.6)*Math.pow(1-seg(m,.28,.8),2.6)),GLIDE=[.03,.46];
// 1 the teacher's ink on her page: [draws from, to]. Scrolling back lifts it off again
const PEN=[[3.52,3.86],[4.42,4.48],[4.48,4.54],[4.54,4.66],[4.62,4.8],[4.78,4.85],[4.93,5.1],[5.08,5.14],[5.88,5.95],[5.96,6.04],[7.32,7.48]],
 way2=(pts)=>{const L=[0];for(let i=1;i<pts.length;i++)L.push(L[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));return u=>{const d=u*L[L.length-1];let i=1;while(i<L.length-1&&L[i]<d)i++;const k=(d-L[i-1])/(L[i]-L[i-1]);return[mix(pts[i-1][0],pts[i][0],k),mix(pts[i-1][1],pts[i][1],k)]}},
 PA=way2([[240,612],[241,660],[250,715],[272,758],[305,775],[340,780],[356,790],[358,822]]),PB=way2([[478,622],[474,652],[461,679],[440,702],[414,722],[392,740],[376,762],[372,790],[372,822]]),
 LOCK=[[350,850],[377,872],[352,896],[347,830]],
 IONS=[0,1].flatMap(b=>[0,1,2,3].map(i=>{const c=document.createElementNS('http://www.w3.org/2000/svg','circle');c.setAttribute('r',7.5);c.setAttribute('class',b?'z':'a');$('#ink').append(c);return{c,b,i}}));
let inkOn=-1;function pen(x,tc){const M=1-seg(tc,8.22,8.55),live=x>3.4&&x<7.6?x:x<=3.4?0:8;INKG.style.opacity=M;if(live===inkOn)return;inkOn=live;
 INK.forEach((e,i)=>{const p=seg(live,...PEN[i]);e.style.strokeDashoffset=1-p;e.style.opacity=p?i?1:mix(1,.0,seg(live,4.3,4.5)):0});
 INT.forEach((e,i)=>{const p=i?seg(live,5.91,6):seg(live,4.84,4.94);e.style.opacity=p?1:0;e.style.clipPath=p<1?`inset(-10% ${100-p*102}% -20% 0)`:'none'});
 for(const{c,b,i}of IONS){const s=5.3+i*.055+b*.012,u=seg(live,s,s+.24),lk=es(seg(live,s+.22,s+.32)),sk=i<3?es(seg(live,5.74+i*.025,5.9+i*.025)):0,f=b?PB:PA,m=f(u*u*(3-2*u)),[lx,ly]=LOCK[i],free=i===3,X=mix(m[0],lx+(b?free?42:16:0)-8,lk),Y=mix(m[1],ly+(b&&free?-6:0),lk);
  c.setAttribute('cx',mix(X,X+[-2,6,-8,0][i],sk));c.setAttribute('cy',mix(Y,[941,936,926,0][i],sk));c.style.opacity=Math.min(seg(live,s,s+.03),free?1-seg(live,6.95,7.15):1-seg(live,5.92+i*.02,6.02+i*.02))}}
// the answers: her page in its slot, equal rows, and a line from the best one to the gap it fills on her page
function bestBuild(B){const o=$('#bs').getBoundingClientRect(),M=beS.parentNode.getBoundingClientRect(),b=beL[0].getBoundingClientRect(),n=beC.getBoundingClientRect(),v=beL.filter(e=>e.offsetHeight);BH=v[1].offsetTop-v[0].offsetTop;beL.forEach(e=>e.R=v.indexOf(e));
 BS=rect(o.left-B.left+o.width/2,o.top-B.top+o.height/2,o.width,-2);const p=pp(BS,ph?600:520,470),x=p[0]+B.left-M.left,y=p[1]+B.top-M.top,you=beL[2].firstElementChild.getBoundingClientRect(),Y=b.top+(you.top-beL[2].getBoundingClientRect().top)+you.height/2-M.top;
 beS.innerHTML=ph?(X=>`<path pathLength="1" d="M${X} ${Y}H${M.width-.3*R-.7*R}Q${M.width-.3*R} ${Y} ${M.width-.3*R} ${Y-.7*R}V${o.bottom-M.top+.3*R}"/>`)(b.right-M.left+.3*R):(X=>`<path pathLength="1" d="M${X} ${Y}C${mix(X,x,.45)} ${Y} ${mix(X,x,.5)} ${y} ${x} ${y}"/>`)(b.left-M.left-.8*R);BP=beS.firstChild}
function bestAt(x){const on=x>14.7&&x<17.1;op(best,on?1-seg(x,16.8,16.92):0);if(!on)return;const a=(e,p,x,y)=>{e.style.opacity=p;e.style.transform=`translate3d(${x*(1-p)}px,${y*(1-p)}px,0)`};
 a(best.firstChild,es(seg(x,14.74,15)),0,1.6*R);a($('#best .think'),es(seg(x,14.94,15.16)),W*.04,0);
 const last=BH?beL.filter(e=>e.offsetHeight).length-1:2,s1=es(seg(x,15.86,16.06)),s2=es(seg(x,16.14,16.34)),you=last===2?2-s1-s2:1-s2,kab=last===2?s2:s2,ra=1+s1;
 beL.forEach((e,i)=>{const p=es(seg(x,15.06+i*.08,15.3+i*.08)),y=([kab,ra,you][i]-e.R)*BH,dim=i===2?1:1-.8*Math.sin(Math.PI*(i?s1:s2));e.style.opacity=p*dim;e.style.zIndex=i===2?1:0;e.style.transform=`translate3d(${W*.04*(1-p)}px,${y}px,0)`;
  beT[i].forEach((t,k)=>{const d=seg(x,[15.55+k*.07,15.7,15.56+k*.105][i],[15.62+k*.07,15.78,15.64+k*.105][i]);t.style.strokeDashoffset=1-d;t.style.opacity=d?1:0})});
 const c=seg(x,16.4,16.52),l=es(seg(x,16.46,16.72));beC.style.opacity=c?1:0;beC.style.clipPath=`inset(-20% ${100-c*105}% -20% 0)`;BP.style.strokeDashoffset=1-l;BP.style.opacity=l?1:0}
// the tree hangs from her page: wherever the camera takes the page, the ideas around it go too. First it grows; later it is simply there, and yours
function growTree(p,xc,mC,r){const first=p<P_('check',0),q=(p-AT0.you)/.32,s=r.w/TR.w,o=first?mC>.29&&xc<SC.Q+.99?mC<XE||xc<SC.Q?1:1-seg(s,ph?1.2:1.6,ph?2:2.6):0:seg(q,.3,.62)*(1-seg(xc,22.42,23.1));op(tree,o);if(!o)return;
 const pre=first&&p<P_('ink',GLIDE[1]),f=(xc-SC.F)/(SC.G-SC.F);tree.style.transform=pre?`translate3d(${TR.x}px,${TR.y}px,0) scale(${pull(mC)})`:`translate3d(${r.x}px,${r.y-TR.py*s}px,0) scale(${s})`;
 const G=(a,b)=>first?es(seg(mC,a,b)):es(seg(q,.3+a*.25,.55+b*.3));TWD[0].style.opacity=first&&mC<.8?0:1;const w=first?0:es(seg(f,.4,.66)),c=first?0:es(seg(f,.16,.3));
 for(let i=0;i<6;i++){const a=.385+[0,.03,.05,.09,.13,.16][i],d=G(a,a+.17),k=G(a+.1,a+.2),e=TWD[i+1];TR.P[i].style.strokeDashoffset=1-d;TR.P[i].style.opacity=d>0?1:0;if(TR.N[i])TR.N[i].style.opacity=k;e.style.opacity=k*(first?1:mix(1,[1,1,1,.55,.55,1][i],c));if(i===2){e.style.color=c?`color-mix(in oklab,var(--cop) ${c*100}%,var(--ink))`:'';shaky.style.opacity=c;TR.go.style.strokeDashoffset=1-w;TR.go.style.opacity=w>0?1:0;TR.rg.style.opacity=c;TR.rg.style.stroke='var(--cop)';TR.rg.style.strokeDasharray='.72 1'}}
 TR.X.forEach((e,i)=>{const d=G(.62+i*.04,.8+i*.04);e.style.strokeDashoffset=1-d;e.style.opacity=d>0?1:0});
 TR.S.forEach((e,i)=>{const a=.56+(i*7%18)*.012,d=G(a,a+.16);e.style.strokeDashoffset=1-d;e.style.opacity=d>0?1:0});
 FAR.forEach((f,i)=>f.e.forEach((e,j)=>e.style.opacity=G(.62+i*.04+j*.02,.78+i*.04+j*.02)*(j?1:.6)))}
const shaky=document.createElement('small');shaky.textContent='not sure yet';TWD[3].append(shaky);
blank.insertAdjacentHTML('beforeend','<svg viewBox="0 0 720 1052"><path pathLength="1" d="M930 238C860 300 800 250 730 196C650 136 560 150 470 172C390 188 290 186 176 188"/></svg>');const gift=blank.querySelector('path');
// the word leaves its row with her page and becomes the middle of the tree
const tie=$('#tie'),tieP=tie.firstChild;
function wordAt(p,mC,r){const on=p>=AT0.ink&&mC<.8;if(!on||ph)tie.style.visibility='hidden';tw.style.visibility=on?'visible':'hidden';if(!on)return;const w=tw.offsetWidth,h=tw.offsetHeight,f=TWD[0].offsetWidth/w,u=es(seg(p,P_('ink',.02),P_('ink',.4))),s=mix(1,Math.min(f*pull(mC),(W-2.4*R)/w),u),X=mix(TA[0]+w/2,TR.x,u),Y=mix(TA[1]+h/2,TR.y,u),k=es(seg(p,P_('ink',.24),P_('ink',.42)));tw.style.color=`color-mix(in oklab,var(--ink) ${k*100}%,var(--teal))`;if(!ph){const o=seg(p,P_('ink',.02),P_('ink',.09))*(1-seg(p,P_('ink',.27),P_('ink',.36))),x0=r.x+r.w/2+.5*R,x1=X-w*s/2-.5*R,m=(x0+x1)/2;tie.style.visibility=o&&x1>x0?'visible':'hidden';tie.style.opacity=o;tieP.setAttribute('d',`M${x0} ${r.y}C${m} ${r.y} ${m} ${Y} ${x1} ${Y}`)}tw.style.transform=`translate3d(${X-w*s/2}px,${Y-h*s/2}px,0) scale(${s})`}
function put(p){const x=clk('a',p),xb=clk('b',p),xc=clk('c',p),t=toT(x),mC=(xc-SC.C)/2.2,fl=es(seg(xb,1.72,2.02))*(1-es(seg(xb,2.78,3.12)));
 // on a tall screen the words sit below, so the dark edge follows their height
 if(ph){let i=0;while(i<SAY.length-1&&p>SAY[i].b)i++;const n=SAY[i],v=SAY[i-1],st=v?mix(v.top,n.top,es(seg(p,v.b,Math.max(v.b+.05,n.a+.08)))):n.top;shade.style.transform=`translateY(${st-(i?5.6:3.6)*R}px)`;shade.style.opacity=(1-seg(x,8.44,8.6)*(1-seg(xc,11.2,11.4)))*(1-seg(p,P_('answers',.04),P_('answers',.16))*(1-seg(p,P_('you',.12),P_('you',.26))))}
 else{shade.style.transform='';const w=es(seg(t,2.6,2.95))*(1-seg(x,7.72,7.98)),k=es(seg(t,8.3,8.6))*(1-es(seg(t,10.36,10.6)));shW.style.opacity=w;shT.style.opacity=k*mix(.3,1,es(seg(t,9.15,9.45)));shade.style.opacity=Math.max(seg(x,.36,.8)*(1-seg(t,.45,.85)),seg(p,P_('stuck',.02),P_('stuck',.18))*(1-seg(p,P_('answers',.06),P_('answers',.26))),seg(t,10.55,10.8)*(1-seg(t,11.6,11.95)))}
 // 1 the search finds nothing; then the chat comes up from below, close, and settles. Her page is first seen here
 const in_=es(seg(x,2.42,3.8)),cs=mix(1.3,1,in_),cy=chatY(t)+(1-in_)*H*1.05,ch=(x>2.42?1:0)*(1-seg(t,3,3.2));op(chat,ch);if(ch)chat.style.transform=`translate3d(${C.sx-(C.sx-C.x)*cs}px,${cy+C.sy*(1-cs)}px,0) scale(${cs})`;
 const up=rise(t);let r;const th=mix(es(seg(t,9.2,10.6))*TILT,-4*RAD,es(seg(t,10.4,11.04)))*(1-seg(t,11.6,11.9)),co=Math.cos(th),si=Math.sin(th);
 if(t<2.66)r=rect(C.sx,cy+C.sy,C.sw*cs);else if(x<7.1)r={...HERS,y:HERS.y+(1-up)*H*.95};
 else if(p<AT0.ink)r=at(x,Z.KX);else if(p<P_('tree',.28)){const g=es(seg(p,P_('ink',GLIDE[0]),P_('ink',GLIDE[1])));r=lerp(OS,treeAt(pull(mC)),g)}else r=p<AT0.climb?at(p,KM):at(t,K);
 const q=quad(r,co);
 page.style.transform=x>=7.1&&p<AT0.ink?flat(r):mat(q,816,1192);{const pw=Math.hypot(q[1][0]-q[0][0],q[1][1]-q[0][1])*(devicePixelRatio||1),m=loaded;mp[0].style.visibility=m&&pw<420?'visible':'hidden';mp[1].style.visibility=m&&pw<190?'visible':'hidden'}op(page,(x>2.42?1:0)*(1-.74*fl));
 page.style.boxShadow=t<2.66||r.w<60?'none':'';glow.style.opacity=seg(t,8.45,8.75)*(1-seg(t,11.75,12.1));page.style.setProperty('--rg',Math.max(2.5,R*.2)*816/r.w+'px');
 bitsAt(x);stopAt(x);bestAt(xb);pen(xb,t);growTree(p,xc,mC,r);wordAt(p,mC,r);
 // the long answer runs past, then the teacher asks and you answer
 {const on=xb>1.74&&xb<3.1;op(flood,on?1:0);if(on)FP.style.transform=`translate3d(0,${mix(FY[0],FY[1],seg(xb,1.76,3.1))}px,0)`}
 if(xb>6&&xb<8.2){let y=0;TK.forEach((e,i)=>{const t=[6.42,6.74,7.16,7.58][i],p=es(seg(xb,t,t+.12));e.style.opacity=p*(ph&&i<2?1-es(seg(xb,[7.14,7.56][i],[7.22,7.64][i])):1);e.style.transform=`translate3d(${e.className==='me'?(1-p)*2*R:0}px,${(1-p)*(e.className==='me'?0:1.2*R)}px,0)`;if(p)y=mix(y,TKY[i],p);if(e.className==='me')e.lastChild.style.setProperty('--u',es(seg(xb,t+.12,t+.24)))});tlk.style.transform=`translate3d(0,${y}px,0)`;fine.style.opacity=seg(xb,7.72,7.84)}
 {const u=seg(p,P_('stuck',.36),P_('stuck',.41)),v=seg(p,P_('stuck',.41),P_('stuck',.47));swp[0].style.opacity=1-u;swp[1].style.opacity=v;cbt.style.opacity=v}
 if(x<3){const S=4*seg(x,.95,2.5);roll.forEach((e,i)=>{const c=Math.floor(S+.5),d=i-Math.max(0,c-1+es(cl((S+.5-c)/.3)));e.style.transform=`translateY(${d*1.45}em)`;e.style.opacity=ph||H<481?cl(1-Math.abs(d)*1.6):cl(1-Math.abs(d)*.62)})}
 const bo=seg(t,11.9,12.15);op(blank,bo);if(bo)blank.style.transform=`translate3d(${r.x-1.05*r.w}px,${r.y}px,0) rotate(-1deg) scale(${r.w/720}) translate(-50%,-50%)`;{const k=es(seg(t,12.3,12.74));gift.style.strokeDashoffset=1-k;gift.style.opacity=k>0?1:0}
 three.forEach((e,i)=>e.style.opacity=seg(p,P_('globe',.31+i*.09),P_('globe',.4+i*.09)));
 // 3 the wall, going out one by one until only hers is left; then the lights come back, and every page lets go and settles
 const wall=t>2.6&&x<9.6,wide=t>8.4&&t<12.1;op(cv,mips&&(wall||wide)?1:0);if(mips&&(wall||wide)){cx.setTransform(dpr,0,0,dpr,0,0);cx.globalAlpha=1;cx.clearRect(0,0,W,H);cx.imageSmoothingQuality='high';
  if(wall)WALL.forEach((o,i)=>{const n=WALL.length,b=cl(o.x/W)*.8+o.o*.2,li=es(seg(x,7.1+b*.3,7.24+b*.3)),off=es(seg(t,3.45+o.o*.72,3.72+o.o*.72))*(1-li),u=es(seg(x,7.28+b*.32,7.8+b*.26)),sx=o.x,sy=o.y+(1-up)*H*(.75+o.z*.5)-(t-3.3)*H*.03*o.z,P=Z.PILE,e=i/(n-1)-.5,px=P.x+Math.sin(i*2.4)*Z.pw*.16,py=P.y+e*Z.pw*.8,pk=Z.pw*1.36/960,f=es(seg(x,8.52+i*.035,9.02+i*.035)),L=Z.F[i%4];
   if(f>=1)return;cx.globalAlpha=mix(1,.09,off)*(1-seg(f,.6,1));const s1=o.k*(1-off*.03);tile(cx,mix(mix(sx,px,u)+Math.sin(x*8+i)*Math.sin(Math.PI*u)*W*.018,L[0],f),mix(mix(sy,py,u),L[1],f)-Math.sin(Math.PI*f)*H*.05,o.i,mix(mix(o.r,Math.sin(i*5)*.035,u),0,f),mix(mix(s1,pk,u),R*2.4/960,f),mix(s1,pk,u)*960*dpr<210||f>.7?1:0)});
  else fieldAt(t,r,th,co,si)}
 SAY.forEach(({e,a,b},i)=>{const o=Math.min(i?seg(p,a,a+.085):1,1-seg(p,b,b+.075)),y=(i?1-es(seg(p,a,a+.125)):0)*1.6*R-seg(p,b,b+.105)*1.6*R;if(!o&&e.off)return;e.off=!o;if(i&&e.pk===undefined)e.pk=!!e.querySelector('.pk');if(e.pk)e.style.setProperty('--u',es(seg(p,a+.07,a+.2)));e.style.opacity=o;e.style.transform=`translateY(${y}px)`;e.style.pointerEvents=o>.5?'':'none'});
 {const v=p>P_('scatter',.22)&&p<P_('next',.1);if(jn.v!==v){jn.v=v;jn.classList.toggle('v',v)}}}
// 4 the climb: from her page to a class, a course, and the horizon
function fieldAt(t,P,th,co,si){const g=cx,s=P.w/680,F=H*.95,out=1-seg(t,11.66,12),pr=(x,y)=>{const Y=y*s,f=F/(F-Y*si);return[P.x+x*s*f,P.y+Y*co*f,f]};if(!out)return;const B=s*GU,l0=lon0(t),seen=seg(t,9.55,9.9),climb=t>10.3;
 // the ground: c is how far it has bent (0 flat, 1 the globe), iF fades the lens from close and wide to far and long
 const c=mix(.0001,1,es(seg(t,10.3,10.92))),iF=(1-es(seg(t,10.5,11.08)))/F,dl=HOME[0]*RAD-l0,sl=Math.sin(dl),kl=Math.cos(dl),vl=HOME[1]*RAD-th,S=Math.sin(vl),C_=Math.cos(vl);
 const Ex=kl,Ey=-S*sl,Ez=-C_*sl,Sx=HV.s*sl,Sy=S*HV.s*kl+C_*HV.c,Sz=C_*HV.s*kl-S*HV.c,Nx=HV.c*sl,Ny=S*HV.c*kl-C_*HV.s,Nz=S*HV.s+C_*HV.c*kl,Bc=B/c;
 let x,y,f,vis,rx,ry,tx,ty;const put3=(a,dx,dy)=>{const q=a*c,sn=Math.sin(q),h=Math.sin(q/2),dr=2*h*h,cs=1-dr,e=sn*dx,o=sn*dy,z=(Ez*e+Sz*o-Nz*dr)*Bc,w=1-z*iF;vis=Ez*e+Sz*o+Nz*cs-iF*Bc*dr;if(w<.12||vis<=0){vis=0;return}f=1/w;
  const Dx=Ex*dx+Sx*dy,Dy=Ey*dx+Sy*dy;x=P.x+(Dx*sn-Nx*dr)*Bc*f;y=P.y+(Dy*sn-Ny*dr)*Bc*f;rx=(Dx*cs-Nx*sn)*f;ry=(Dy*cs-Ny*sn)*f;tx=(Sx*dx-Ex*dy)*f;ty=(Sy*dx-Ey*dy)*f};
 const ok=seg(t,10.5,10.68),toPage=w=>ok*(1-seg(w,gR*.095,gR*.225)),go=es(seg(t,11.08,11.5)),reach=.07+go*3.2;
 // the edge of the ground: a horizon at first, the rim of the globe at the end; the same circle all the way
 if(climb&&iF*Bc<60){const cz=1+iF*Bc*Nz,wx=Nx*iF*Bc,wy=Ny*iF*Bc,L=Math.hypot(wx,wy,cz),ux=wx/L,uy=wy/L,uz=cz/L,cp=iF*Bc/L,sp=Math.sqrt(Math.max(0,1-cp*cp)),h=Math.hypot(ux,uz),ax=uz/h,az=-ux/h,bx=uy*az,by=uz*ax-ux*az,bz=-uy*ax,pt=[];
  for(let i=0;i<=72;i++){const q=i/72*6.2832+1.5708,m=Math.cos(q)*sp,n=Math.sin(q)*sp,X=(ux*cp+ax*m+bx*n-Nx)*Bc,Y=(uy*cp+by*n-Ny)*Bc,Z=(uz*cp+az*m+bz*n-Nz)*Bc,w=1-Z*iF;pt.push(w>.06?[P.x+X/w,P.y+Y/w]:null)}
  const all=pt.every(Boolean),vin=seg(t,10.34,10.6);let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const p of pt)if(p){x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}
  const r=(x1-x0)/2,X=(x0+x1)/2,Y=(y0+y1)/2,disc=all?1-seg(r,W*1.2,W*2.2):0;
  if(disc){g.globalAlpha=disc*out;let q=g.createRadialGradient(X,Y,r*.96,X,Y,r*1.16);q.addColorStop(0,'rgba(255,206,140,.3)');q.addColorStop(.3,'rgba(255,190,120,.1)');q.addColorStop(1,'rgba(255,180,100,0)');g.fillStyle=q;g.beginPath();g.arc(X,Y,r*1.16,0,7);g.fill();q=g.createRadialGradient(X-r*.3,Y-r*.4,0,X,Y,r);q.addColorStop(0,'#26221c');q.addColorStop(1,'#12110f');g.fillStyle=q;g.beginPath();g.arc(X,Y,r,0,7);g.fill()}
  if(disc<1){g.lineJoin='round';for(let j=1;j<=8;j++){g.globalAlpha=(1-disc)*vin*out*.026;g.strokeStyle='rgb(255,198,130)';g.lineWidth=j*j*.0016*Math.min(W,H)*1.1;g.beginPath();let on=0;for(const p of pt){if(!p){on=0;continue}on?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]);on=1}g.stroke()}}}
 g.save();g.imageSmoothingQuality='low';
 // colleges, each one a cluster until it is small enough to be a single page of the globe
 if(seen&&(!ok||62000*s*3>gR*.095)){const far=6e6*es(seg(t,10.46,10.9))+15e4;
  for(const o of TOWN){put3(o.a,o.dx,o.dy);if(!vis)continue;const w=59000*o.k*s*f;if(x<-w||x>W+w||y<-w||y>H+w)continue;const near=o.d<150000,k=(1-toPage(62000*s*f))*(o.on?1:1-seg(t,10.56,10.74)),lit=near?es(seg(t,9.8+o.d/150000*.3,10.05+o.d/150000*.3)):cl((far/o.d-1)*3),al=seen*k*mix(.13,1,lit)*cl(f*2.6+.25)*mix(1,cl(vis*5),c)*out;if(al<.02)continue;
   if(o.on&&k<1){const X=x,Y=y;put3(o.on.a,o.on.dx,o.on.dy);if(!vis)continue;const m=es(1-k);x=mix(X,x,m);y=mix(Y,y,m)}
   const q=w*1.7/f,m=cl(Math.floor(Math.log2(1280/(q*f*dpr))),0,7),ex=(rx*o.dx-tx*o.dy)*dpr,ey=(ry*o.dx-ty*o.dy)*dpr,ox=(rx*o.dy+tx*o.dx)*dpr,oy=(ry*o.dy+ty*o.dx)*dpr,cr=Math.cos(o.r),sr=Math.sin(o.r);g.globalAlpha=al;g.setTransform(ex*cr+ox*sr,ey*cr+oy*sr,ox*cr-ex*sr,oy*cr-ey*sr,x*dpr,y*dpr);g.drawImage(spr(o.v)[m],-q/2,-q/2,q,q)}
  g.setTransform(dpr,0,0,dpr,0,0)}
 const near=seg(s,NR,NR*1.5);if(near){const m=cl(Math.floor(Math.log2(400/Math.max(960*s*dpr,1))),0,5);if(s<.05){g.globalAlpha=seg(.05/s,2,7)*.75*out;const q=106000*s;g.drawImage(GLOW,P.x-q/2,P.y-q*co/2,q,q*co)}g.imageSmoothingQuality='high';
  for(const o of MINE){const a=o.own?8.45+Math.min(o.d/3600,1)*.35:9.25+Math.min(o.d/26000,1)*.4,on=es(seg(t,a,a+.25))*out;if(on<=0||o.y*s*si>=F*.8)continue;const[x,y,f]=pr(o.x,o.y),w=960*s*f*(o.k||1);if(x<-w||x>W+w||y<-w||y>H+w)continue;g.globalAlpha=on;g.save();g.translate(x,y);g.scale(1,co);tile(g,0,0,o.i,o.r,s*f*(o.k||1)*mix(1.12,1,on),o.k?Math.max(0,m-1):m);g.restore()}}
 {const k=(1-near)*(1-toPage(62000*s));if(k>.01){const w=100300*s,m=cl(Math.floor(Math.log2(1280/(w*dpr))),0,7);g.setTransform(Ex*dpr,Ey*dpr,Sx*dpr,Sy*dpr,P.x*dpr,P.y*dpr);g.globalAlpha=out*k;g.drawImage(spr(3)[m],-w/2,-w/2,w,w)}}
 g.restore();
 // and the pages of the globe, on the same ground

 if(ok){const A=out,w=B*1.7*RAD*.86,m=cl(Math.floor(Math.log2(100/(w*dpr))),0,2),src=LIT[m],sw=100>>m,sh=75>>m;g.imageSmoothingQuality='low';
  const dim=mix(.85,.5,seg(t,10.6,11));if(GLB){GLB.draw({V:[P.x,P.y,w,A],K:[c,Bc,iF],E:[Ex,Ey,Ez],S:[Sx,Sy,Sz],N:[Nx,Ny,Nz],L:[gR*.095,gR*.225,dim,reach],M:[ok,62000*s,0]});g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.drawImage(GLB.c,0,0)}else for(const p of LAND){put3(p.a,p.dx,p.dy);if(vis<.02||x<-w||x>W+w||y<-w||y>H+w)continue;const k=toPage(62000*s*f);if(k<.02)continue;const lit=cl((reach-p.a)*5+.5);g.globalAlpha=A*k*mix(dim,1,lit)*cl(.3+vis*1.1);g.setTransform((rx*p.cb+tx*p.sb)*dpr,(ry*p.cb+ty*p.sb)*dpr,(tx*p.cb-rx*p.sb)*dpr,(ty*p.cb-ry*p.sb)*dpr,x*dpr,y*dpr);g.drawImage(src,p.i%6*sw,(p.i/6|0)*sh,sw,sh,-w/2,-w*.4,w,w*.8)}
  const o=face(spot(...HOME),l0),X=P.x-o.x*B,Y=P.y-o.y*B;
  g.setTransform(dpr,0,0,dpr,0,0);
  if(go){const u0=Math.max(1.4,R*.11),h=spot(...HOME),v=p=>{const f=face(p,l0);return[f.x,f.y,f.z]},a=v(h);g.strokeStyle=g.fillStyle='oklch(.76 .1 178)';g.lineCap='round';g.lineWidth=u0;
   for(const c of DEST){const q=cl(reach/c.a),b=v(c),sn=Math.sin(c.a),lift=.03+c.a*.07;let on=0;g.globalAlpha=A*.85;g.beginPath();for(let i=0;i<=40;i++){const u=q*i/40,e=Math.sin((1-u)*c.a)/sn,k=Math.sin(u*c.a)/sn,z=1+lift*Math.sin(Math.PI*u),x=(a[0]*e+b[0]*k)*z,y=(a[1]*e+b[1]*k)*z,d=(a[2]*e+b[2]*k)*z;if(d<0&&x*x+y*y<1){on=0;continue}on?g.lineTo(X+x*B,Y+y*B):g.moveTo(X+x*B,Y+y*B);on=1}g.stroke();if(q===1&&b[2]>.05){g.beginPath();g.arc(X+b[0]*B,Y+b[1]*B,u0*2,0,7);g.fill()}}}}
 // her page can be found from any height
 const k=seg(28/P.w,1,1.6)*out;if(k){const rr=Math.max(P.w,.8*R);g.globalAlpha=k;g.strokeStyle='oklch(.76 .1 178)';g.lineWidth=Math.max(2.5,R*.2);g.beginPath();g.ellipse(P.x,P.y,rr,rr*mix(1,.5,th/TILT),0,0,7);g.stroke();g.fillStyle='oklch(.76 .1 178)';g.beginPath();g.ellipse(P.x,P.y,R*.22,R*.17,0,0,7);g.fill()}g.globalAlpha=1}
function read(){let g=cl(scrollY/span)*LEN;if(RM)g=STOPS[Math.round(cl(scrollY/span)*(STOPS.length-1))];goal=g;if(g>.03||scrollY>10)rest()}
function loop(now){raf=0;if(tick&&now){const d=now-tick;late=d>24&&d<250?late+1:Math.max(0,late-.34);if(late>7&&fine_>.5){fine_*=.78;late=0;dpr*=.78;cv.width=W*dpr;cv.height=H*dpr}}if(/\b[sm]\b/.test(document.body.className))return;const d=goal-cur;if(cur<0||RM||Math.abs(d)<.0006||Math.abs(d)>1.5)cur=goal;else cur+=d*(back?.5:.17);put(cur);tick=cur!==goal?now||0:0;if(cur!==goal)raf=requestAnimationFrame(loop)}
addEventListener('scroll',()=>{read();if(!raf&&cur!==goal)raf=requestAnimationFrame(loop)},{passive:true});
let lw=innerWidth,lh=innerHeight;addEventListener('resize',()=>{if(innerWidth!==lw||Math.abs(innerHeight-lh)>(ph?120:0)){lw=innerWidth;lh=innerHeight;const at=goal;build();if(!/\b[sm]\b/.test(document.body.className)){scrollTo({top:RM?span*Math.max(0,STOPS.indexOf(at))/(STOPS.length-1):span*at/LEN,behavior:'instant'});goal=at;cur=-1;loop()}}});
// keyboard: tabbing to a button brings its part of the story on screen
SAY.forEach(({e,m})=>e.addEventListener('focusin',()=>{if(+e.style.opacity<.9)scrollTo({top:RM?span*STOPS.reduce((b,v,i)=>Math.abs(v-m)<Math.abs(STOPS[b]-m)?i:b,0)/(STOPS.length-1):span*m/LEN,behavior:'instant'})}));
build();document.fonts.ready.then(build);addEventListener('load',()=>setTimeout(rest,60));
var back=0;const halt=()=>{cancelAnimationFrame(back);back=0};for(const n of ['wheel','touchstart','keydown','pointerdown'])addEventListener(n,halt,{passive:true});
$('.wm').addEventListener('click',e=>{if(/\b[sm]\b/.test(document.body.className))return;e.preventDefault();halt();const from=scrollY;if(RM||from<2){scrollTo({top:0,behavior:'instant'});return}const ms=700+from/span*LEN*330;let t0=0;const go=n=>{t0||=n;const k=cl((n-t0)/ms),q=(1-Math.cos(Math.PI*k))/2;scrollTo({top:from*(1-q),behavior:'instant'});back=k<1?requestAnimationFrame(go):0};back=requestAnimationFrame(go)});
let keep=0;addEventListener('click',e=>{const a=e.target.closest('a');if(a&&!/\b[sm]\b/.test(document.body.className))keep=scrollY},true);
const qs=$('#qs'),qi=$('.qi');let qin=0,qt=0;
const fold=(d,on)=>{const w=d.querySelector('.an'),from=d.open?w.offsetHeight:0;w.getAnimations().forEach(a=>a.cancel());d.classList.toggle('x',on);if(RM){d.open=on;return}if(on)d.open=true;const to=on?w.scrollHeight:0;if(from===to){d.open=on;return}const a=w.animate([{height:from+'px',opacity:from?1:0},{height:to+'px',opacity:on?1:0}],{duration:Math.min(420,220+Math.abs(to-from)*.45),easing:'cubic-bezier(.3,0,.1,1)',fill:'forwards'});a.onfinish=()=>{if(!on)d.open=false;a.cancel()}};
const qd=[...document.querySelectorAll('#qs details')];qd.forEach(d=>d.firstElementChild.addEventListener('click',e=>{e.preventDefault();const on=!d.classList.contains('x');qd.forEach(o=>{if(o!==d&&o.classList.contains('x'))fold(o,false)});fold(d,on)}));
const away=()=>{clearTimeout(qt);if(RM){qs.close();return}qs.classList.add('out');qt=setTimeout(()=>{qs.classList.remove('out');qs.close()},250)};const shut=()=>{if(qin)history.back();else{history.replaceState(null,'',location.pathname+location.search);away()}};
$('#qx').onclick=()=>{if(!qs.classList.contains('out'))shut()};qs.addEventListener('cancel',e=>{e.preventDefault();if(!qs.classList.contains('out'))shut()});qs.addEventListener('click',e=>{if(e.target===qs&&!qs.classList.contains('out'))shut()});for(const n of ['wheel','touchmove'])addEventListener(n,e=>{if(qs.open&&(!qi.contains(e.target)||qi.scrollHeight<=qi.clientHeight))e.preventDefault()},{passive:false});
const rt=e=>{if(location.hash==='#end'){history.replaceState(null,'',location.pathname+location.search);scrollTo({top:1e7,behavior:'instant'});return}const h=location.hash,q=h==='#questions'||h==='#credits';if(q){if(!e)scrollTo({top:1e7,behavior:'instant'});qin=!!e;clearTimeout(qt);qs.classList.remove('out');qd.forEach(d=>{d.querySelector('.an').getAnimations().forEach(a=>a.cancel());d.classList.toggle('x',d.open=h==='#credits'&&d.id==='cred')});if(!qs.open)qs.showModal();qi.scrollTop=0;if(h==='#credits')$('#cred').scrollIntoView({block:'start'});return}if(qs.open){qin=0;if(!h){away();return}qs.close()}const m=false,s=h==='#invite';const was=/\b[sm]\b/.test(document.body.className);document.body.classList.toggle('s',s);document.body.classList.toggle('m',m);$('#tb').textContent=s||m?'Back':'Sign in';$('#tb').href=s||m?'#':BASE_AT+'../?start';if(s)$('#code').focus();if(m){if(h==='#credits')$('#credits').open=true;h==='#more'?scrollTo({top:0,behavior:'instant'}):$(h).scrollIntoView()}else if(s)scrollTo({top:0,behavior:'instant'});else if(was){build();scrollTo({top:keep,behavior:'instant'})}};$('#inv').addEventListener('submit',e=>{e.preventDefault();const c=$('#code').value.trim().replace(/[?#].*$/,'').replace(/\/+$/,'').split('/').pop().trim();if(c)location.href=BASE_AT+'../j/'+encodeURIComponent(c)});
addEventListener('hashchange',rt);rt();
//C each drawing plays once: when most of it, or half a screen of it, is up. Anything above the screen counts as seen, so a jump past it never leaves it unplayed
{const A=document.querySelectorAll('#also article,#who li'),go=a=>a.classList.add('on');if(RM||!window.IntersectionObserver)A.forEach(go);
else{const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting&&(e.intersectionRatio>.55||e.intersectionRect.height>innerHeight*.42)){go(e.target.closest('article,li'));io.unobserve(e.target)}}),{rootMargin:'99999px 0px -12% 0px',threshold:[...Array(21).keys()].map(i=>i/20)});A.forEach(a=>io.observe(a.querySelector('.v')||a))}}
///C
// "Sign in": the camera moves in on the blank page (last scene), or the page fades (anywhere else). Coming back undoes it
{let out=[],warm=0;const root=document.documentElement,atEnd=()=>!RM&&goal>P_('next',.3)&&!/\b[sm]\b/.test(document.body.className),bare=()=>location.pathname+location.search;
let vt;const undo=()=>{out.forEach(a=>a.cancel());out=[];if(vt)vt.remove();vt=0;root.classList.remove('go')};
addEventListener('pageshow',e=>{if(!e.persisted)return;undo();if(location.hash==='#end')history.replaceState(null,'',bare())});
// the app's own files are fetched while the last scene is read, so the next page is quick
const ahead=()=>{if(warm||navigator.connection&&navigator.connection.saveData)return;warm=1;fetch(BASE_AT+'../?start').then(r=>r.text()).then(h=>{for(const[,u]of h.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+\.(?:js|css))"/g)){const l=document.createElement('link');l.rel='prefetch';l.href=u;document.head.append(l)}}).catch(()=>{})};
addEventListener('scroll',()=>{if(!warm&&goal>P_('globe',.3))ahead()},{passive:true});
addEventListener('click',e=>{const a=e.target.closest('a');if(!a||!/\?start$/.test(a.href)||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();if(out.length)return;ahead();
 const go=()=>{location.href=a.href},play=(el,k,o)=>{const m=el.animate(k,{duration:950,easing:'cubic-bezier(.5,0,.15,1)',fill:'both',...o});out.push(m);return m},gone={duration:300,easing:'ease-out'};
 if(!atEnd()){play($('.top .b.q'),[{opacity:1},{opacity:0}],gone);play(jn,[{opacity:0}],gone);play($('#pg'),[{opacity:1},{opacity:0}],{...gone,duration:240}).onfinish=go;return}
 root.classList.add('go');const m=$('#mat').getBoundingClientRect(),w=Math.max(m.width,m.height*.7777),x=m.left+m.width/2,y=m.top-w*.1753+w*1.4611/2;
 play(blank,[{transform:blank.style.transform},{transform:`translate3d(${x}px,${y}px,0px) rotate(0deg) scale(${w/720}) translate(-50%,-50%)`}]).onfinish=()=>{try{sessionStorage.setItem('ph-turn','1')}catch{}history.replaceState(null,'',bare()+'#end');vt=document.createElement('style');vt.textContent='@view-transition{navigation:auto}';document.head.append(vt);go()};
 play(page,[{transform:'translate3d(0px,0px,0px) '+page.style.transform},{transform:`translate3d(${W*.45}px,0px,0px) `+page.style.transform}]);
 play(gift,[{opacity:1},{opacity:0}],gone);play(shade,[{opacity:0}],gone);
 play($('#s-next'),[{opacity:1,transform:'none'},{opacity:0,transform:'translateX(-28px)'}],gone);play($('.top .b.q'),[{opacity:1},{opacity:0}],gone);
 play($('.top'),[{opacity:1},{opacity:0}],{duration:700,pseudoElement:'::before'});play($('#mat'),[{opacity:0},{opacity:1}],{duration:ph?300:450,delay:ph?0:420,easing:'ease-in-out'});
 play($('#sg'),[{opacity:0,transform:'translateX(28px)'},{opacity:1,transform:'none'}],{duration:450,delay:430,easing:'cubic-bezier(.22,1,.36,1)'})})}
