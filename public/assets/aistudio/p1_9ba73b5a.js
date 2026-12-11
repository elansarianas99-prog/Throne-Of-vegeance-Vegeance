
P1
 · JS
'use strict';
/* ============ أدوات ============ */
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
const rand=(a,b)=>a+Math.random()*(b-a);
const pick=a=>a[Math.floor(Math.random()*a.length)];
const TAU=Math.PI*2;
function angDiff(a,b){let d=(b-a)%TAU;if(d>Math.PI)d-=TAU;if(d<-Math.PI)d+=TAU;return d}
function lerpAng(a,b,t){return a+angDiff(a,b)*t}
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const rng=mulberry(20261210);
const C=h=>new THREE.Color(h).convertSRGBToLinear();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function hash2(x,y){let h=Math.imul(x,374761393)+Math.imul(y,668265263)|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296}
function vnoise(x,y){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);const a=hash2(xi,yi),b=hash2(xi+1,yi),c=hash2(xi,yi+1),d=hash2(xi+1,yi+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v}
function fbm(x,y,o){let s=0,a=.5,f=1;for(let i=0;i<o;i++){s+=a*vnoise(x*f,y*f);f*=2.03;a*=.5}return s}
const hexStr=n=>'#'+('000000'+n.toString(16)).slice(-6);
 
/* ============ الصوت (مولَّد برمجياً) ============ */
const AU={ctx:null,master:null,on:true,noise:null,mode:'calm',amb:null};
function auInit(){
  if(AU.ctx){if(AU.ctx.state==='suspended')AU.ctx.resume();return}
  try{
    const AC=window.AudioContext||window.webkitAudioContext;AU.ctx=new AC();
    AU.master=AU.ctx.createGain();AU.master.gain.value=AU.on?.6:0;AU.master.connect(AU.ctx.destination);
    const len=AU.ctx.sampleRate*2,buf=AU.ctx.createBuffer(1,len,AU.ctx.sampleRate),d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=Math.random()*2-1;AU.noise=buf;
    AU.ambG=AU.ctx.createGain();AU.ambG.gain.value=.0;AU.ambG.connect(AU.master);
    startAmbience();startMusic();
  }catch(e){AU.ctx=null}
}
function auVol(){if(AU.master)AU.master.gain.value=AU.on?.6:0}
function tone(f,dur,type,vol,slide,delay,dest){
  if(!AU.ctx||!AU.on)return;const t=AU.ctx.currentTime+(delay||0);
  const o=AU.ctx.createOscillator(),g=AU.ctx.createGain();o.type=type||'sine';o.frequency.setValueAtTime(f,t);
  if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(20,f*slide),t+dur);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol||.2,t+.01);g.gain.exponentialRampToValueAtTime(.0008,t+dur);
  o.connect(g);g.connect(dest||AU.master);o.start(t);o.stop(t+dur+.05);
}
function nburst(dur,vol,f0,f1,q,type,delay){
  if(!AU.ctx||!AU.on)return;const t=AU.ctx.currentTime+(delay||0);
  const s=AU.ctx.createBufferSource();s.buffer=AU.noise;s.playbackRate.value=rand(.8,1.2);
  const fl=AU.ctx.createBiquadFilter();fl.type=type||'bandpass';fl.Q.value=q||1;fl.frequency.setValueAtTime(f0,t);fl.frequency.exponentialRampToValueAtTime(Math.max(30,f1),t+dur);
  const g=AU.ctx.createGain();g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);
  s.connect(fl);fl.connect(g);g.connect(AU.master);s.start(t,rand(0,1),dur+.05);
}
/* همهمة صوت بشري (بدون كلام) */
function mumble(dur,pitch,vol){
  if(!AU.ctx||!AU.on)return;const t=AU.ctx.currentTime,n=Math.max(2,Math.floor(dur*4.5));
  const o=AU.ctx.createOscillator(),o2=AU.ctx.createOscillator(),g=AU.ctx.createGain(),f1=AU.ctx.createBiquadFilter(),f2=AU.ctx.createBiquadFilter();
  o.type='sawtooth';o2.type='square';o.frequency.value=pitch;o2.frequency.value=pitch*1.005;
  f1.type='bandpass';f1.Q.value=6;f2.type='bandpass';f2.Q.value=8;
  g.gain.value=0;const mix=AU.ctx.createGain();mix.gain.value=.5;
  o.connect(f1);o2.connect(f2);f1.connect(g);f2.connect(g);g.connect(AU.master);
  for(let i=0;i<n;i++){const tt=t+i*(dur/n);f1.frequency.setValueAtTime(rand(400,900),tt);f2.frequency.setValueAtTime(rand(1200,2400),tt);
    o.frequency.setValueAtTime(pitch*rand(.88,1.15),tt);o2.frequency.setValueAtTime(pitch*rand(.88,1.15),tt);
    g.gain.setValueAtTime(0,tt);g.gain.linearRampToValueAtTime((vol||.05)*rand(.6,1),tt+.03);g.gain.linearRampToValueAtTime(.005,tt+dur/n*.85)}
  g.gain.linearRampToValueAtTime(0,t+dur);o.start(t);o2.start(t);o.stop(t+dur+.1);o2.stop(t+dur+.1);
}
function scream(dur){
  if(!AU.ctx||!AU.on)return;const t=AU.ctx.currentTime;
  const o=AU.ctx.createOscillator(),lfo=AU.ctx.createOscillator(),lg=AU.ctx.createGain(),g=AU.ctx.createGain(),f=AU.ctx.createBiquadFilter();
  o.type='sawtooth';o.frequency.setValueAtTime(520,t);o.frequency.linearRampToValueAtTime(980,t+dur*.25);o.frequency.linearRampToValueAtTime(760,t+dur);
  lfo.frequency.value=7;lg.gain.value=45;lfo.connect(lg);lg.connect(o.frequency);
  f.type='bandpass';f.Q.value=2.2;f.frequency.setValueAtTime(1300,t);f.frequency.linearRampToValueAtTime(2100,t+dur*.3);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.32,t+.06);g.gain.setValueAtTime(.3,t+dur*.7);g.gain.linearRampToValueAtTime(0,t+dur);
  o.connect(f);f.connect(g);g.connect(AU.master);o.start(t);lfo.start(t);o.stop(t+dur+.1);lfo.stop(t+dur+.1);
  const s=AU.ctx.createBufferSource();s.buffer=AU.noise;const nf=AU.ctx.createBiquadFilter();nf.type='bandpass';nf.frequency.value=2800;nf.Q.value=1;const ng=AU.ctx.createGain();ng.gain.setValueAtTime(.0,t);ng.gain.linearRampToValueAtTime(.18,t+.1);ng.gain.linearRampToValueAtTime(0,t+dur);
  s.loop=true;s.connect(nf);nf.connect(ng);ng.connect(AU.master);s.start(t);s.stop(t+dur+.1);
}
function heartbeat(n,gap){for(let i=0;i<n;i++){tone(58,.22,'sine',.55,.6,i*gap);tone(52,.2,'sine',.4,.6,i*gap+.2)}}
const SFX={
  door(){nburst(.35,.35,300,120,.8,'lowpass');tone(90,.3,'square',.12,.6)},
  step(){nburst(.07,.06,500,200,1.5)},
  rooster(){[600,780,640,820,560].forEach((f,i)=>tone(f,.28,'sawtooth',.07,1.18,i*.22))},
  chirp(){tone(rand(2600,3800),.09,'sine',.04,1.4);tone(rand(2600,3800),.09,'sine',.04,1.3,.12)},
  stab(){nburst(.18,.7,2500,300,1.5);tone(80,.3,'square',.4,.4);tone(160,.15,'sawtooth',.2,.3,.02)},
  thud(){nburst(.4,.7,300,50,.7,'lowpass');tone(55,.5,'sine',.6,.5)},
  yelp(){tone(900,.25,'triangle',.18,1.5);tone(1200,.2,'triangle',.15,.7,.15)},
  growl(){nburst(.8,.3,200,120,3,'bandpass');tone(70,.8,'sawtooth',.12,.9)},
  creak(){tone(rand(120,190),.5,'sawtooth',.05,rand(.8,1.3));nburst(.35,.05,900,500,3)},
  click(){tone(680,.05,'square',.06,1)},
  breath(){nburst(.6,.18,700,300,.7,'bandpass')},
  crumble(){nburst(1.2,.55,600,80,.6,'lowpass');for(let i=0;i<8;i++)nburst(.1,.25,rand(300,900),150,1.2,'bandpass',i*.12)},
  magic(){nburst(.9,.3,300,3000,2);tone(300,.9,'sawtooth',.1,3)}
};
/* أصوات الخلفية */
function startAmbience(){
  const t0=AU.ctx;
  const s=t0.createBufferSource();s.buffer=AU.noise;s.loop=true;
  const f=t0.createBiquadFilter();f.type='lowpass';f.frequency.value=380;
  const g=t0.createGain();g.gain.value=.035;s.connect(f);f.connect(g);g.connect(AU.master);s.start();
  setInterval(()=>{
    if(!AU.ctx||!AU.on)return;
    if(AU.amb==='night'){for(let i=0;i<3;i++){const d=i*.11;tone(4200+i*60,.05,'sine',.012,1,d);}}
    if(AU.amb==='city'&&Math.random()<.5)mumble(rand(.5,1.4),rand(110,180),.012);
    if(AU.amb==='city'&&Math.random()<.1)SFX.chirp();
    if(AU.amb==='morning'&&Math.random()<.5)SFX.chirp();
  },520);
}
const DORIAN=[0,2,3,5,7,9,10];
function startMusic(){
  const root=146.83;let step=0;
  const bar=()=>{
    if(!AU.ctx||!AU.on)return;
    const m=AU.mode;if(m==='none')return;
    const t=AU.ctx.currentTime;
    if(m==='calm'||m==='guild'){
      const chord=[0,0,3,5][step%4];
      [0,7,12].forEach((s,i)=>{const o=AU.ctx.createOscillator(),g=AU.ctx.createGain();o.type='sine';o.frequency.value=root*Math.pow(2,(s+chord)/12)*.5;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.03,t+1.2);g.gain.linearRampToValueAtTime(0,t+4.2);o.connect(g);g.connect(AU.master);o.start(t);o.stop(t+4.3)});
      const n=3+Math.floor(Math.random()*3);for(let k=0;k<n;k++){const sc=DORIAN[Math.floor(Math.random()*7)];tone(root*2*Math.pow(2,sc/12),.9,'triangle',.07,.98,k*rand(.45,.8))}
      if(m==='guild'&&Math.random()<.7)tone(root*Math.pow(2,DORIAN[Math.floor(Math.random()*7)]/12)*4,.5,'square',.02,1,1.2)
    }else if(m==='tense'||m==='horror'){
      [0,.7].forEach(dt=>{const o=AU.ctx.createOscillator(),g=AU.ctx.createGain();o.type='sawtooth';o.frequency.value=root*.5*(1+dt*.02);const f=AU.ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=m==='horror'?500:320;
        g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(m==='horror'?.09:.05,t+1.5);g.gain.linearRampToValueAtTime(0,t+4);o.connect(f);f.connect(g);g.connect(AU.master);o.start(t);o.stop(t+4.2)});
      if(Math.random()<.6)tone(root*Math.pow(2,[1,3,6][Math.floor(Math.random()*3)]/12),1.8,'sine',.04,.99,rand(.3,2))
    }
    step++;
  };
  bar();setInterval(bar,4000);
}
 