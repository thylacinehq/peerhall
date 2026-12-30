const $=s=>document.querySelector(s),RM=matchMedia('(prefers-reduced-motion:reduce)').matches,cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),es=t=>t*t*t*(t*(6*t-15)+10),mix=(a,b,t)=>a+(b-a)*t,seg=(t,a,b)=>cl((t-a)/(b-a));
const mp=document.querySelectorAll('.mp'),way=$('#way'),stick=$('.stick'),desk=$('#desk'),page=$('#page'),glow=$('#page u'),ring=$('#ring'),chat=$('#chat'),slot=$('#chat i'),last=$('#chat .last'),topics=$('#topics'),TL=[...topics.children],cv=$('#field'),cx=cv.getContext('2d'),shade=$('#shade'),shW=$('#shW'),shT=$('#shT'),three=[...document.querySelectorAll('#s7 span')];
// each line of the story: when it is on screen, and where a still version of it is taken
const SAY=[['#s0',-1,.36,0],['#s1',.56,1.55,1.2],['#s2',1.68,2.7,2.6],['#s3',2.92,4.2,3.85],['#s4',4.42,5.42,5.25],['#s5',5.56,6.32,6.2],['#s6',6.46,7.14,7.05],['#s7',7.26,8.2,8.1],['#s8a',8.5,9.2,9.15],['#s8b',9.36,10.34,10.3],['#s9',10.8,11.58,11.54],['#s10',11.98,99,12.8]].map(([q,a,b,m])=>({e:$(q),a,b,m}));
const END=12.8,W0=10.3,W1=11.5,WX=.84,UE=END+WX,toT=u=>u<W0?u:u<W1+WX?W0+(u-W0)*(W1-W0)/(W1-W0+WX):u-WX,toU=t=>t<W0?t:t<W1?W0+(t-W0)*(W1-W0+WX)/(W1-W0):t+WX, // the bend to the globe gets more scroll
 TILT=1.2,PH=1192/816;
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
function sprites(){GLOW=document.createElement('canvas');GLOW.width=GLOW.height=128;{const g=GLOW.getContext('2d'),r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'rgba(255,206,130,.55)');r.addColorStop(.35,'rgba(255,186,100,.2)');r.addColorStop(1,'rgba(255,170,80,0)');g.fillStyle=r;g.fillRect(0,0,128,128)}
 SPR=[];for(let v=0;v<4;v++){const c=document.createElement('canvas');c.width=c.height=1280;const g=c.getContext('2d');g.translate(640,640);g.scale(640/50150,640/50150);for(const t of v===3?MINE:college(false))tile(g,t.x,t.y,t.i,t.r,t.k||1,t.k?2:3);g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='source-atop';g.fillStyle='rgba(255,222,170,.2)';g.fillRect(0,0,1280,1280);g.globalCompositeOperation='lighter';g.globalAlpha=.35;g.drawImage(c,0,0);g.globalAlpha=v===3?.75:.5;g.globalCompositeOperation='destination-over';g.drawImage(GLOW,0,0,1280,1280);SPR.push(shrink(c,1280,1280,7))}}
const blank=document.createElement('div');blank.className='abs ph';blank.id='blank';blank.style.cssText='width:720px;height:1052px';blank.innerHTML='<img alt="" decoding="async" data-s="img/blank.webp">';blank.setAttribute('aria-hidden','true');stick.insertBefore(blank,topics);
const far=new Image();far.onload=()=>{const c=document.createElement('canvas');c.width=2400;c.height=1200;c.getContext('2d').drawImage(far,0,0); // decoded now, so the wall does not stall mid-scroll
 mips=shrink(c,2400,1200,5);LIT=mips.slice(2,5).map(a=>{const q=document.createElement('canvas');q.width=a.width;q.height=a.height;const g=q.getContext('2d');g.drawImage(a,0,0);g.globalCompositeOperation='source-atop';g.fillStyle='rgba(255,222,170,.22)';g.fillRect(0,0,q.width,q.height);g.globalCompositeOperation='lighter';g.globalAlpha=.3;g.drawImage(a,0,0);return q});globeGL();sprites();cur=-1;read();raf||=requestAnimationFrame(loop)};

let NR,gR,W,H,ph,was,R,D,K,C,T,WALL=[],HERS,span,dpr,cur=-1,goal=0,raf=0;
const PQ=[[1443.7,201],[2242.8,240.7],[2187,1404.5],[1416,1369.6]]; // the page's corners in the desk photo
const rect=(x,y,w,rot=0,rx=0,ry=0)=>({x,y,w,rot,rx,ry});
function quad(r,co=1){const c=Math.cos(r.rot*Math.PI/180),s=Math.sin(r.rot*Math.PI/180),a=r.rx*Math.PI/180,b=r.ry*Math.PI/180,d=r.w*2.6;return[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([u,v])=>{let x=u*r.w,y=v*r.w*PH;[x,y]=[x*c-y*s,x*s+y*c];const z=x*Math.sin(b)+y*Math.sin(a),k=d/(d+z);return[r.x+x*Math.cos(b)*k,r.y+y*Math.cos(a)*k*co]})}
function mat(q,w,h){const[[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=q,a1=x1-x2,a2=x3-x2,a3=x0-x1+x2-x3,b1=y1-y2,b2=y3-y2,b3=y0-y1+y2-y3,t=a1*b2-a2*b1,g=(a3*b2-a2*b3)/t,k=(a1*b3-a3*b1)/t;return`matrix3d(${[(x1-x0+g*x1)/w,(y1-y0+g*y1)/w,0,g/w,(x3-x0+k*x3)/h,(y3-y0+k*y3)/h,0,k/h,0,0,1,0,x0,y0,0,1].join()})`}
function build(){W=innerWidth;H=stick.clientHeight;ph=W<=H;R=parseFloat(getComputedStyle(document.documentElement).fontSize);span=way.offsetHeight-H;dpr=Math.min(devicePixelRatio||1,2,Math.sqrt(3.4e6/(W*H)));cv.width=W*dpr;cv.height=H*dpr;
 if(ph!==was){was=ph;seed=11;MINE=college(true);if(mips)sprites()}
 const slim=W/H<.52,di=$('#di'),src=slim?'img/desk-s.webp':'img/desk.webp';if(di.getAttribute('src')!==src)di.src=src;
 const pad=SAY[0].e.offsetLeft,head=4.6*R,top=i=>SAY[i].e.offsetTop,zone=i=>{const t=top(i);return{y:(head+t-1.2*R)/2,h:t-1.2*R-head}};
 // desk photo: where it sits so the real page fills the free side of the screen
 const box=slim?[1060,60,1400,1628]:[0,0,3000,1688],s=ph?Math.max(slim?W/1390:0,(top(0)-2.6*R)/1290):Math.max(H/1345,W/2700),px=ph?W/2:W*.715,oy=ph?3*R-150*s:H*.5-(150+1345/2-10)*s;
 D={s,box,x:px-1823*s,y:oy};desk.style.width=box[2]+'px';desk.style.height=box[3]+'px';D.q=PQ.map(([x,y])=>[D.x+x*s,D.y+y*s]);
 // the chat, with her page as the first message
 const fx=ph?W/2:W*.7,cw=ph?Math.min(W-2*pad,30*R):Math.min(W*.44,37*R),sw=ph?Math.min(cw*.62,(zone(1).h-6*R)/PH):H*.56/PH;chat.style.setProperty('--cw',cw+'px');chat.style.setProperty('--sw',sw+'px');
 const sx=slot.offsetLeft+sw/2,sy=slot.offsetTop+slot.offsetHeight/2,ly=last.offsetTop+last.offsetHeight/2;C={x:fx-cw/2,sx:fx-cw/2+sx,sy,sw,y0:(ph?zone(1).y-.5*R:H*.5)-sy,y1:(ph?top(2)-3.4*R-last.offsetHeight/2:H*.6)-ly,h:chat.offsetHeight};
 // the wall that goes dark
 {const cols=ph?3:5,vh=ph?top(3)+R:H,rows=ph?Math.max(3,Math.min(5,Math.round(vh/(W/3*.86)))):3,w=W/cols,h=vh/rows,me=ph?cols*(rows>>1)+1:8;seed=31;WALL=[];let n=0;for(let i=0;i<cols*rows;i++){const c=i%cols,r=i/cols|0,x=(c+.5)*w,y=(r+.5)*h;if(i===me){HERS=rect(x,y,Math.min(h*1.12/PH,w*.86),-3);continue}if(n>13)break;WALL.push({i:[0,1,2,3,7,5,6,4,8,13,10,11,12,9][n++],x:x+(rnd()-.5)*w*.16,y:y+(rnd()-.5)*h*.16,k:Math.max(w,h/.75)*(1.08+rnd()*.14)/960,r:(rnd()-.5)*.2,z:.6+rnd()*.8,o:rnd()})}
  WALL.map((o,i)=>[o,i]).sort((a,b)=>a[0].o-b[0].o).forEach(([o],i)=>o.o=i/(WALL.length-1))}
 // the topic list
 {const w=ph?Math.min(W*.47,zone(4).h/PH):Math.min(W*.255,H*.8/PH),x=ph?pad+w/2:W*.572,y=ph?zone(4).y:H*.52,lx=x+w/2+(ph?1.1*R:W*.022),f=Math.min((W-lx-(ph?pad*.6:pad))/7.15,ph?3*R:H*.078);T={x,y,w,lx,f,g:Math.min(f*1.75,w*PH/5.2)};topics.style.fontSize=f+'px'}
 const zw=ph?Math.min(W*1.28,H*.8):Math.min(W*.74,H*1.3),zx=ph?W/2:W*.7,zy=ph?zone(6).y:H*.5; // puts the second tube in the middle
 const full=ph?Math.min(W*.78,zone(7).h*.98/PH):Math.min(W*.36,H*.8/PH);
 const uC=ph?Math.min(W*1.04/3240,zone(8).h*1.06/4400):Math.min(W*.98/5400,H*.7/2650),yC=ph?zone(8).y:H*.635,uF=Math.max(W*.15,H*(ph?.13:.17))/50000,xF=ph?W*.5:W*.54,yF=ph?top(10)*.72:H*.76,we=ph?Math.min(W*.6,zone(11).h/PH):Math.min(W*.3,H*.8/PH),xe=(ph?W*.4:W*.63)+we*1.05,ye=ph?zone(11).y:H*.52;
 gR=ph?Math.min(W*.43,(top(10)-head)*.44):Math.min(H*.41,W*.25);const gx=ph?W/2:W*.725,gy=ph?(head+top(10)-1.5*R)/2:H*.53,me=spot(...HOME),ball=t=>{const o=face(me,lon0(t));return rect(gx+o.x*gR,gy+o.y*gR,gR/GU*680)};
 NR=uF*2.35;
 // the camera on her page: time, place, and whether it eases there or drifts
 K=[[4.2,HERS],[4.85,rect(T.x,T.y,T.w),1],[5.42,rect(T.x,T.y,T.w*1.02)],[6.02,rect(zx-zw*.09,zy-zw*PH*.27,zw,-1.5,0,ph?0:-9),1],[7.1,rect(zx-zw*1.05*.09,zy-zw*1.05*PH*.28,zw*1.05,-1,0,ph?0:-5)],[7.55,rect(fx,ph?zone(7).y:H*.515,full,1),1],[8.25,rect(fx,ph?zone(7).y:H*.515,full*.96,.6)],[8.85,rect(W*.5,yC,680*uC),1],[9.25,rect(W*.5,yC,660*uC)],[10,rect(xF,yF,680*uF*2.1),1],[10.3,rect(xF,yF,680*uF*1.98)],[11.1,ball(11.1),2],[11.6,ball(11.6)],[12.2,rect(xe,ye,we,1),1],[END,rect(xe,ye,we*1.01,1)]];
 cur=-1;read();if(!raf)raf=requestAnimationFrame(loop)}
const lerp=(a,b,u,v=u,w=mix(a.w,b.w,u))=>({x:mix(a.x,b.x,v),y:mix(a.y,b.y,v),w,rot:mix(a.rot,b.rot,u),rx:mix(a.rx,b.rx,u),ry:mix(a.ry,b.ry,u)});
function at(t){let i=0;while(i<K.length-1&&t>K[i+1][0])i++;const[ta,a]=K[i],[tb,b,e]=K[Math.min(i+1,K.length-1)];if(ta===tb||t<=ta)return a;let u=seg(t,ta,tb);if(e===2)u=zo(u);else if(e)u=es(u);const w=Math.exp(mix(Math.log(a.w),Math.log(b.w),u)),z=b.w/a.w,v=z>1.5||z<.66?(w-a.w)/(b.w-a.w):u;return lerp(a,b,u,e===2?es(u):v,w)}
// speed up for a fifth, hold one speed, slow down for the last two fifths
const zo=u=>{const a=.22,b=.4,v=1/(1-a/2-b/2);return u<a?v*u*u/2/a:u<1-b?v*(u-a/2):1-v*(1-u)*(1-u)/2/b};
const op=(e,o)=>{e.style.opacity=o;e.style.visibility=o<.01?'hidden':'visible'};
let loaded=0;function rest(){if(loaded)return;loaded=1;document.querySelectorAll('[data-s]').forEach(i=>{i.src=i.dataset.s});far.src='img/field.webp'}
const chatY=t=>mix(C.y0,C.y1,1-Math.pow(1-seg(t,1.1,2.5),1.2))-es(seg(t,2.62,3.2))*H*1.05;
const rise=t=>es(seg(t,2.62,3.3));
function put(t){
 // on a tall screen the words sit below, so the dark edge follows their height
 if(ph){let i=0;while(i<SAY.length-1&&t>SAY[i].b)i++;const n=SAY[i],p=SAY[i-1],st=p?mix(p.e.offsetTop,n.e.offsetTop,es(seg(t,p.b,n.a+.16))):n.e.offsetTop;shade.style.transform=`translateY(${st-(i?5.6:3.6)*R}px)`}else{shade.style.transform='';const w=es(seg(t,2.6,2.95))*(1-es(seg(t,4.2,4.5))),k=es(seg(t,8.15,8.5))*(1-es(seg(t,10.36,10.6)));shW.style.opacity=w;shT.style.opacity=k*mix(.3,1,es(seg(t,9.15,9.45)));shade.style.opacity=Math.max(1-seg(t,.45,.85),seg(t,5.42,5.62)*(1-seg(t,7.15,7.5)),seg(t,10.55,10.8)*(1-seg(t,11.6,11.95)))}
 // 1 the desk, and the page lifting off it into the chat
 const lift=es(seg(t,.22,.95));desk.style.transform=`translate3d(${D.x+D.box[0]*D.s}px,${D.y+D.box[1]*D.s}px,0) scale(${D.s})`;op(desk,1-seg(t,.32,.72));
 const cy=chatY(t),ch=es(seg(t,.62,1))*(1-seg(t,3,3.2));op(chat,ch);if(ch)chat.style.transform=`translate3d(${C.x}px,${cy}px,0)`;
 const up=rise(t),th=mix(es(seg(t,9.2,10.6))*TILT,-4*RAD,es(seg(t,10.4,11.04)))*(1-seg(t,11.6,11.9)),co=Math.cos(th),si=Math.sin(th),r=t<2.66?rect(C.sx,cy+C.sy,C.sw):t<4.2?{...HERS,y:HERS.y+(1-up)*H*.95}:at(t);
 let q=quad(r,co);if(lift<1)q=q.map((p,i)=>{const o=D.q[i],k=cl(lift*1.25-(i<2?0:.25));return[mix(o[0],p[0],k),mix(o[1],p[1],k)-Math.sin(Math.PI*lift)*H*.03]});
 page.style.transform=mat(q,816,1192);{const pw=(q[1][0]-q[0][0])*(devicePixelRatio||1),m=loaded;mp[0].style.visibility=m&&pw<520?'visible':'hidden';mp[1].style.visibility=m&&pw<230?'visible':'hidden'}op(page,seg(t,.12,.26));
 page.style.boxShadow=t>.95&&t<2.66||r.w<60?'none':'';glow.style.opacity=seg(t,8.2,8.5)*(1-seg(t,11.75,12.1));page.style.setProperty('--rg',Math.max(2.5,R*.2)*816/r.w+'px');ring.style.strokeDashoffset=1-es(seg(t,6.4,6.8));ring.style.opacity=1-seg(t,8.15,8.5);
 // 2 the topic list runs past until it finds hers
 const to=seg(t,4.5,4.8)*(1-seg(t,5.4,5.62));op(topics,to);if(to){const run=(1-es(seg(t,4.45,5)))*3;TL.forEach((e,i)=>{const d=i-4+run,hit=i===4?es(seg(t,4.85,5.05)):0;e.style.opacity=i===4?mix(.4,1,hit):Math.max(0,.62-Math.abs(d)*.13);e.style.color=i===4?`color-mix(in oklch,var(--teal) ${hit*100}%,var(--ink))`:'';e.style.transform=`translate3d(${T.lx}px,${T.y+d*T.g-T.f*.5}px,0)`})}
 const bo=seg(t,11.9,12.15);op(blank,bo);if(bo)blank.style.transform=`translate3d(${r.x-1.05*r.w}px,${r.y}px,0) rotate(-1deg) scale(${r.w/720}) translate(-50%,-50%)`;
 three.forEach((e,i)=>e.style.opacity=seg(t,7.26+i*.17,7.42+i*.17));
 // 3 the wall, going out one by one until only hers is left
 const wall=t>2.6&&t<4.75,wide=t>8.4&&t<12.1;op(cv,mips&&(wall||wide)?1:0);if(mips&&(wall||wide)){cx.setTransform(dpr,0,0,dpr,0,0);cx.globalAlpha=1;cx.clearRect(0,0,W,H);cx.imageSmoothingQuality='high';
  if(wall)for(const o of WALL){const off=es(seg(t,3.45+o.o*.72,3.72+o.o*.72)),a=mix(1,.09,off)*(1-seg(t,4.35,4.7));cx.globalAlpha=a;tile(cx,o.x,o.y+(1-up)*H*(.75+o.z*.5)-(t-3.3)*H*.03*o.z,o.i,o.r,o.k*(1-off*.03),o.k*960*dpr<210?1:0)}
  else fieldAt(t,r,th,co,si)}
 SAY.forEach(({e,a,b},i)=>{const o=Math.min(i?seg(t,a,a+.16):1,1-seg(t,b,b+.14)),y=(i?1-es(seg(t,a,a+.24)):0)*1.6*R-seg(t,b,b+.2)*1.6*R;e.style.opacity=o;e.style.transform=`translateY(${y}px)`;e.style.pointerEvents=o>.5?'':'none'})}
// 4 the climb: from her page to a class, a course, and the horizon
function fieldAt(t,P,th,co,si){const g=cx,s=P.w/680,F=H*.95,out=1-seg(t,11.6,11.84),pr=(x,y)=>{const Y=y*s,f=F/(F-Y*si);return[P.x+x*s*f,P.y+Y*co*f,f]};if(!out)return;const B=s*GU,l0=lon0(t),seen=seg(t,9.55,9.9),climb=t>10.3;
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
   const q=w*1.7/f,m=cl(Math.floor(Math.log2(1280/(q*f*dpr))),0,7),ex=(rx*o.dx-tx*o.dy)*dpr,ey=(ry*o.dx-ty*o.dy)*dpr,ox=(rx*o.dy+tx*o.dx)*dpr,oy=(ry*o.dy+ty*o.dx)*dpr,cr=Math.cos(o.r),sr=Math.sin(o.r);g.globalAlpha=al;g.setTransform(ex*cr+ox*sr,ey*cr+oy*sr,ox*cr-ex*sr,oy*cr-ey*sr,x*dpr,y*dpr);g.drawImage(SPR[o.v][m],-q/2,-q/2,q,q)}
  g.setTransform(dpr,0,0,dpr,0,0)}
 const near=seg(s,NR,NR*1.5);if(near){const m=cl(Math.floor(Math.log2(400/Math.max(960*s*dpr,1))),0,5);if(s<.05){g.globalAlpha=seg(.05/s,2,7)*.75*out;const q=106000*s;g.drawImage(GLOW,P.x-q/2,P.y-q*co/2,q,q*co)}g.imageSmoothingQuality='high';
  for(const o of MINE){const a=o.own?8.45+Math.min(o.d/3600,1)*.35:9.25+Math.min(o.d/26000,1)*.4,on=es(seg(t,a,a+.25))*out;if(on<=0||o.y*s*si>=F*.8)continue;const[x,y,f]=pr(o.x,o.y),w=960*s*f*(o.k||1);if(x<-w||x>W+w||y<-w||y>H+w)continue;g.globalAlpha=on;g.save();g.translate(x,y);g.scale(1,co);tile(g,0,0,o.i,o.r,s*f*(o.k||1)*mix(1.12,1,on),o.k?Math.max(0,m-1):m);g.restore()}}
 {const k=(1-near)*(1-toPage(62000*s));if(k>.01){const w=100300*s,m=cl(Math.floor(Math.log2(1280/(w*dpr))),0,7);g.setTransform(Ex*dpr,Ey*dpr,Sx*dpr,Sy*dpr,P.x*dpr,P.y*dpr);g.globalAlpha=out*k;g.drawImage(SPR[3][m],-w/2,-w/2,w,w)}}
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
function read(){let g=toT(cl(scrollY/span)*UE);if(RM)g=SAY[Math.round(cl(scrollY/span)*(SAY.length-1))].m;goal=g;if(g>.05||scrollY>10)rest()}
function loop(){raf=0;if(document.body.classList.contains('s'))return;const d=goal-cur;if(cur<0||RM||Math.abs(d)<.0012||Math.abs(d)>3)cur=goal;else cur+=d*.17;put(cur);if(cur!==goal)raf=requestAnimationFrame(loop)}
addEventListener('scroll',()=>{read();if(!raf&&cur!==goal)raf=requestAnimationFrame(loop)},{passive:true});
let lw=innerWidth,lh=innerHeight;addEventListener('resize',()=>{if(innerWidth!==lw||Math.abs(innerHeight-lh)>(ph?120:0)){lw=innerWidth;lh=innerHeight;build()}});
// keyboard: tabbing to a button brings its part of the story on screen
SAY.forEach(({e,m},i)=>e.addEventListener('focusin',()=>{if(+e.style.opacity<.9)scrollTo({top:RM?span*i/(SAY.length-1):span*toU(m)/UE,behavior:'instant'})}));
build();document.fonts.ready.then(build);addEventListener('load',()=>setTimeout(rest,600));
const rt=()=>{const h=location.hash,s=h==='#invite';document.body.classList.toggle('s',s);$('#tb').textContent=s?'Back':'Sign in';$('#tb').href=s?'#':'../?start';if(s)$('#code').focus();if(s||!h)scrollTo({top:0,behavior:'instant'});if(!s)build()};
$('#inv').addEventListener('submit',e=>{e.preventDefault();const c=$('#code').value.trim().replace(/[?#].*$/,'').replace(/\/+$/,'').split('/').pop().trim();if(c)location.href='../j/'+encodeURIComponent(c)});
addEventListener('hashchange',rt);rt();
//C each drawing plays once: when most of it, or half a screen of it, is up. Anything above the screen counts as seen, so a jump past it never leaves it unplayed
{const A=document.querySelectorAll('#also article'),go=a=>a.classList.add('on');if(RM||!window.IntersectionObserver)A.forEach(go);
else{const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting&&(e.intersectionRatio>.55||e.intersectionRect.height>innerHeight*.42)){go(e.target.parentNode);io.unobserve(e.target)}}),{rootMargin:'99999px 0px -12% 0px',threshold:[...Array(21).keys()].map(i=>i/20)});A.forEach(a=>io.observe(a.querySelector('.v')||a))}}
///C
