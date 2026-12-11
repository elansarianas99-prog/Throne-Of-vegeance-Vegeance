
P2
 · JS
/* ============ المحرك ============ */
const canvas=$('c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();
scene.fog=new THREE.FogExp2(C(0xbcd8f0),.004);
const camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.1,3000);
addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();const b=$('blood');b.width=innerWidth;b.height=innerHeight});
{const b=$('blood');b.width=innerWidth;b.height=innerHeight}
 
function mat(c,o){return new THREE.MeshStandardMaterial(Object.assign({color:C(c),roughness:.85,metalness:.05,flatShading:true},o||{}))}
function box(w,h,d,m,x,y,z){const me=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);me.position.set(x||0,y||0,z||0);me.castShadow=true;me.receiveShadow=true;return me}
function cyl(rt,rb,h,seg,m,x,y,z){const me=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),m);me.position.set(x||0,y||0,z||0);me.castShadow=true;me.receiveShadow=true;return me}
function sph(r,m,x,y,z,ws,hs){const me=new THREE.Mesh(new THREE.SphereGeometry(r,ws||10,hs||8),m);me.position.set(x||0,y||0,z||0);me.castShadow=true;return me}
 
/* ---- الضوء والسماء ---- */
const hemi=new THREE.HemisphereLight(C(0xbcd8f0),C(0x3a3020),.6);scene.add(hemi);
const sun=new THREE.DirectionalLight(C(0xfff1d6),1.2);
sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
{const sc=sun.shadow.camera;sc.left=-60;sc.right=60;sc.top=60;sc.bottom=-60;sc.near=1;sc.far=350}
sun.shadow.bias=-.0006;sun.shadow.normalBias=.5;
scene.add(sun);scene.add(sun.target);
const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,
  uniforms:{top:{value:new THREE.Color(0x2f7fd8)},hor:{value:new THREE.Color(0xbcd8f0)},bot:{value:new THREE.Color(0x30403a)}},
  vertexShader:'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'uniform vec3 top;uniform vec3 hor;uniform vec3 bot;varying vec3 vP;void main(){float h=vP.y;vec3 c=h>0.?mix(hor,top,pow(clamp(h,0.,1.),.55)):mix(hor,bot,clamp(-h*3.,0.,1.));gl_FragColor=vec4(c,1.);}'});
const sky=new THREE.Mesh(new THREE.SphereGeometry(1500,24,16),skyMat);sky.renderOrder=-10;scene.add(sky);
const sunDisc=new THREE.Mesh(new THREE.SphereGeometry(40,16,12),new THREE.MeshBasicMaterial({color:C(0xfff2c0),fog:false}));scene.add(sunDisc);
const moonDisc=new THREE.Mesh(new THREE.SphereGeometry(32,16,12),new THREE.MeshBasicMaterial({color:C(0xe8eeff),fog:false}));scene.add(moonDisc);
const starGeo=new THREE.BufferGeometry();{const p=new Float32Array(1800*3);for(let i=0;i<1800;i++){const u=Math.random()*TAU,v=Math.random()*.98+.02,r=Math.sqrt(1-v*v);p[i*3]=Math.cos(u)*r*1400;p[i*3+1]=v*1400;p[i*3+2]=Math.sin(u)*r*1400}starGeo.setAttribute('position',new THREE.BufferAttribute(p,3))}
const stars=new THREE.Points(starGeo,new THREE.PointsMaterial({color:0xffffff,size:4,sizeAttenuation:false,transparent:true,opacity:0,fog:false,depthWrite:false}));scene.add(stars);
const cTopD=new THREE.Color(0x2f7fd8),cHorD=new THREE.Color(0xbcd8f0),cTopN=new THREE.Color(0x02040c),cHorN=new THREE.Color(0x0c1730),cTopS=new THREE.Color(0x3a4a8a),cHorS=new THREE.Color(0xf29a5c);
const tmpC=new THREE.Color(),tmpC2=new THREE.Color();
let env={tod:.3,fog:.004,hemiMul:1,sunMul:1},nightAmt=0;
function updateSky(focus){
  const a=(env.tod-.25)*TAU,sy=Math.sin(a),sx=Math.cos(a);
  const day=smooth(-.08,.32,sy);nightAmt=1-smooth(-.25,.05,sy);
  const dusk=(1-smooth(0,.38,Math.abs(sy)))*(sy>-.3?1:0);
  tmpC.copy(cTopN).lerp(cTopD,day).lerp(cTopS,dusk*.6);
  tmpC2.copy(cHorN).lerp(cHorD,day).lerp(cHorS,dusk*.85);
  skyMat.uniforms.top.value.copy(tmpC);skyMat.uniforms.hor.value.copy(tmpC2);
  skyMat.uniforms.bot.value.copy(tmpC2).multiplyScalar(.6);
  scene.fog.color.copy(tmpC2).multiplyScalar(.9).convertSRGBToLinear();
  scene.fog.density=env.fog;
  hemi.color.copy(tmpC).convertSRGBToLinear().lerp(C(0xffffff),.4);hemi.intensity=(.16+.5*day)*env.hemiMul;
  hemi.groundColor.copy(C(0x3a3020)).multiplyScalar(.4+.6*day);
  const sdir=new THREE.Vector3(sx*.9,sy,.35).normalize();
  const useSun=sy>-.08;const ld=useSun?sdir:sdir.clone().negate();
  sun.position.set(focus.x+ld.x*120,focus.y+Math.max(20,ld.y*120),focus.z+ld.z*120);
  sun.target.position.set(focus.x,focus.y,focus.z);
  const warm=1-smooth(.05,.5,Math.abs(sy));
  sun.color.copy(C(0xfff1d6)).lerp(C(0xff9a4a),warm*.8*(useSun?1:0));
  if(!useSun)sun.color.copy(C(0x7f9fe8));
  sun.intensity=(useSun?(.1+1.25*smooth(-.08,.35,sy)):(.38*(1-day)))*env.sunMul;
  sky.position.copy(camera.position);
  sunDisc.position.copy(camera.position).addScaledVector(sdir,1300);sunDisc.visible=sy>-.12;
  moonDisc.position.copy(camera.position).addScaledVector(sdir,-1300);moonDisc.visible=sy<.1;
  stars.position.copy(camera.position);stars.material.opacity=nightAmt*.95;
}
 
/* ============ المشاهد ============ */
const SCENES={};let cur=null,building=null;
function mkScene(id,def){const g=new THREE.Group();g.visible=false;scene.add(g);const s=Object.assign({id,g,ob:new Map(),acts:[],ints:[],lights:[],h:()=>0,indoor:false,bounds:null,env:{tod:.3,fog:.004,hemiMul:1,sunMul:1}},def||{});SCENES[id]=s;return s}
function showScene(id){
  for(const k in SCENES)SCENES[k].g.visible=(k===id);
  cur=SCENES[id];env=cur.env;sun.visible=!cur.indoor;
  AU.amb=cur.amb||null;
}
const OB_CELL=16;const obKey=(cx,cz)=>(cx+500)*1000+(cz+500);
function addOb(x,z,r,sc){const s=sc||building;const k=obKey(Math.floor(x/OB_CELL),Math.floor(z/OB_CELL));let a=s.ob.get(k);if(!a){a=[];s.ob.set(k,a)}a.push({x,z,r})}
function obBox(x,z,w,d,ry,sc){const r=Math.min(w,d)*.5*.92;const L=Math.max(w,d),n=Math.max(1,Math.ceil(L/(r*1.4)));const al=w>=d;
  for(let i=0;i<n;i++){const t=n===1?0:(i/(n-1)-.5)*(L-2*r);const lx=al?t:0,lz=al?0:t;addOb(x+lx*Math.cos(ry)+lz*Math.sin(ry),z-lx*Math.sin(ry)+lz*Math.cos(ry),r,sc)}}
function collide(p,rad){
  const s=cur;const cx=Math.floor(p.x/OB_CELL),cz=Math.floor(p.z/OB_CELL);
  for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
    const a=s.ob.get(obKey(cx+dx,cz+dz));if(!a)continue;
    for(const o of a){const ex=p.x-o.x,ez=p.z-o.z,rr=o.r+rad,d2=ex*ex+ez*ez;if(d2<rr*rr&&d2>1e-6){const d=Math.sqrt(d2);p.x=o.x+ex/d*rr;p.z=o.z+ez/d*rr}}
  }
  const b=s.bounds;if(b){p.x=clamp(p.x,b[0]+rad,b[1]-rad);p.z=clamp(p.z,b[2]+rad,b[3]-rad)}
}
 
/* ============ جسيمات ============ */
const PN=500;
const pPos=new Float32Array(PN*3),pCol=new Float32Array(PN*3),pVel=new Float32Array(PN*3),pBase=new Float32Array(PN*3),pLife=new Float32Array(PN),pMax=new Float32Array(PN),pGrav=new Float32Array(PN);
let pHead=0;
const pGeo=new THREE.BufferGeometry();
pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));pGeo.setAttribute('color',new THREE.BufferAttribute(pCol,3));
const spriteTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.35,'rgba(255,255,255,.6)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
const pts=new THREE.Points(pGeo,new THREE.PointsMaterial({size:.5,map:spriteTex,vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,sizeAttenuation:true}));
pts.frustumCulled=false;scene.add(pts);
function emit(x,y,z,n,col,spd,life,grav,up){
  for(let k=0;k<n;k++){
    const i=pHead++%PN,a=Math.random()*TAU,b=Math.random()*2-1,r=Math.sqrt(1-b*b),s=spd*rand(.3,1);
    pPos[i*3]=x;pPos[i*3+1]=y;pPos[i*3+2]=z;
    pVel[i*3]=Math.cos(a)*r*s;pVel[i*3+1]=b*s+(up||0);pVel[i*3+2]=Math.sin(a)*r*s;
    pBase[i*3]=col[0];pBase[i*3+1]=col[1];pBase[i*3+2]=col[2];pLife[i]=pMax[i]=life*rand(.6,1.1);pGrav[i]=grav||0;
  }
}
function updateParticles(dt){
  for(let i=0;i<PN;i++){
    if(pLife[i]<=0){pCol[i*3]=pCol[i*3+1]=pCol[i*3+2]=0;continue}
    pLife[i]-=dt;const f=Math.max(0,pLife[i]/pMax[i]);pVel[i*3+1]-=pGrav[i]*dt;
    pPos[i*3]+=pVel[i*3]*dt;pPos[i*3+1]+=pVel[i*3+1]*dt;pPos[i*3+2]+=pVel[i*3+2]*dt;
    pCol[i*3]=pBase[i*3]*f;pCol[i*3+1]=pBase[i*3+1]*f;pCol[i*3+2]=pBase[i*3+2]*f;
  }
  pGeo.attributes.position.needsUpdate=true;pGeo.attributes.color.needsUpdate=true;
}
 
/* ============ الوجوه ============ */
function mkCanvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function faceCanvas(skin,o){
  o=o||{};const c=mkCanvas(96,96),x=c.getContext('2d');
  x.fillStyle=skin;x.fillRect(0,0,96,96);
  let g=x.createRadialGradient(48,50,10,48,50,60);g.addColorStop(0,'rgba(255,255,255,.12)');g.addColorStop(1,'rgba(0,0,0,.22)');x.fillStyle=g;x.fillRect(0,0,96,96);
  x.fillStyle='rgba(220,90,90,.18)';x.beginPath();x.ellipse(22,62,9,6,0,0,TAU);x.ellipse(74,62,9,6,0,0,TAU);x.fill();
  const hair=o.hair||'#2a1a10';
  if(o.beard){x.fillStyle=hair;x.beginPath();x.moveTo(8,56);x.quadraticCurveTo(48,64,88,56);x.lineTo(88,96);x.lineTo(8,96);x.closePath();x.fill();x.fillStyle=skin;x.beginPath();x.ellipse(48,76,12,5,0,0,TAU);x.fill()}
  const eye=(cx)=>{x.fillStyle='#fff';x.beginPath();x.ellipse(cx,44,9,6,0,0,TAU);x.fill();x.fillStyle=o.eye||'#3a2a1a';x.beginPath();x.arc(cx,44,4.4,0,TAU);x.fill();x.fillStyle='#000';x.beginPath();x.arc(cx,44,2,0,TAU);x.fill();x.strokeStyle='rgba(0,0,0,.55)';x.lineWidth=1.5;x.beginPath();x.ellipse(cx,44,9,6,0,Math.PI,TAU);x.stroke()};
  eye(30);eye(66);
  x.strokeStyle=o.brow||hair;x.lineWidth=3.4;x.lineCap='round';
  const mood=o.mood||'neutral';
  const by=mood==='angry'?[-3,3]:mood==='sad'?[3,-3]:[0,0];
  x.beginPath();x.moveTo(19,32+by[0]);x.lineTo(40,31+by[1]);x.stroke();x.beginPath();x.moveTo(56,31+by[1]);x.lineTo(77,32+by[0]);x.stroke();
  x.strokeStyle='rgba(90,50,30,.4)';x.lineWidth=2;x.beginPath();x.moveTo(48,48);x.lineTo(45,62);x.lineTo(51,63);x.stroke();
  x.strokeStyle='#7a3a30';x.lineWidth=2.6;x.beginPath();
  if(mood==='smile'){x.moveTo(34,73);x.quadraticCurveTo(48,84,62,73)}else if(mood==='sad'||mood==='angry'){x.moveTo(36,78);x.quadraticCurveTo(48,70,60,78)}else{x.moveTo(37,76);x.lineTo(59,76)}
  x.stroke();
  return c;
}
function screamify(src){
  const c=mkCanvas(96,96),x=c.getContext('2d');x.drawImage(src,0,0);
  x.fillStyle='#240408';x.beginPath();x.ellipse(48,77,14,19,0,0,TAU);x.fill();
  x.fillStyle='#f4eee2';x.beginPath();x.ellipse(48,64,11,4,0,0,TAU);x.fill();
  x.fillStyle='#8a1e28';x.beginPath();x.ellipse(48,86,8,5,0,0,TAU);x.fill();
  x.strokeStyle='rgba(30,15,10,.9)';x.lineWidth=4;x.lineCap='round';
  x.beginPath();x.moveTo(17,24);x.lineTo(40,17);x.stroke();x.beginPath();x.moveTo(56,17);x.lineTo(79,24);x.stroke();
  x.fillStyle='rgba(200,0,0,.12)';x.fillRect(0,0,96,96);
  return c;
}
function texFrom(c){const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=4;return t}
function photoFaceCanvas(img,cr,skin){
  const c=mkCanvas(96,96),x=c.getContext('2d');x.fillStyle=skin;x.fillRect(0,0,96,96);
  const base=Math.min(img.width,img.height)/cr.zoom;
  const sx=clamp(cr.cx-base/2,-img.width,img.width),sy=clamp(cr.cy-base/2,-img.height,img.height);
  x.drawImage(img,sx,sy,base,base,0,0,96,96);
  const g=x.createRadialGradient(48,48,30,48,48,58);g.addColorStop(0,'rgba(0,0,0,0)');
  const col=new THREE.Color(skin);g.addColorStop(1,'rgba('+Math.round(col.r*255)+','+Math.round(col.g*255)+','+Math.round(col.b*255)+',1)');
  x.fillStyle=g;x.fillRect(0,0,96,96);return c;
}
function avgColor(c,x0,y0,w,h){const d=c.getContext('2d').getImageData(x0,y0,w,h).data;let r=0,g=0,b=0,n=0;for(let i=0;i<d.length;i+=4){r+=d[i];g+=d[i+1];b+=d[i+2];n++}return [r/n,g/n,b/n]}
const rgbHex=a=>'#'+a.map(v=>('0'+Math.round(clamp(v,0,255)).toString(16)).slice(-2)).join('');
 
/* ============ الشخصيات ============ */
function makeSword(col,len,glow){
  len=len||1.1;const g=new THREE.Group();
  const bm=new THREE.MeshStandardMaterial({color:C(col),roughness:.25,metalness:.85,flatShading:true,emissive:glow?C(glow):C(0),emissiveIntensity:glow?.7:0});
  g.add(box(.1,len,.03,bm,0,.3+len/2,0));
  const tip=new THREE.Mesh(new THREE.ConeGeometry(.07,.25,4),bm);tip.position.y=.3+len+.12;tip.rotation.y=Math.PI/4;g.add(tip);
  g.add(box(.42,.07,.12,mat(0xc9a24a,{metalness:.7}),0,.28,0));g.add(cyl(.05,.05,.3,6,mat(0x3a2410),0,.1,0));g.add(sph(.07,mat(0xc9a24a,{metalness:.7}),0,-.07,0,6,5));
  return g;
}
function makeStaff(orbCol){
  const g=new THREE.Group();g.add(cyl(.04,.05,2.2,6,mat(0x4a3220),0,.7,0));
  const orb=new THREE.Mesh(new THREE.SphereGeometry(.16,10,8),new THREE.MeshStandardMaterial({color:C(orbCol),emissive:C(orbCol),emissiveIntensity:1.6}));orb.position.y=1.9;g.add(orb);
  const tw=new THREE.Mesh(new THREE.TorusGeometry(.17,.03,5,10),mat(0x3a2a18));tw.position.y=1.82;tw.rotation.x=Math.PI/2;g.add(tw);g.userData.orb=orb;return g;
}
function makeSpear(){const g=new THREE.Group();g.add(cyl(.035,.04,2.6,6,mat(0x6a4a28),0,.9,0));const t=new THREE.Mesh(new THREE.ConeGeometry(.08,.4,4),mat(0xbfc4cc,{metalness:.8}));t.position.y=2.3;g.add(t);return g}
function makeTorch(){
  const g=new THREE.Group();g.add(cyl(.04,.05,.9,6,mat(0x4a3220),0,.35,0));
  const f=new THREE.Mesh(new THREE.ConeGeometry(.12,.35,6),new THREE.MeshBasicMaterial({color:C(0xff9a2a)}));f.position.y=.95;g.add(f);
  const L=new THREE.PointLight(C(0xff8a2a),1.6,22,1.6);L.position.y=1.1;g.add(L);g.userData.f=f;g.userData.L=L;return g;
}
function buildHuman(o){
  const g=new THREE.Group(),P={};
  const mS=mat(o.skin||0xd9a679),mC=mat(o.cloth||0x7a5a3a),mP=mat(o.pants||0x3a2d22),mA=mat(o.armor||o.cloth||0x777777,{metalness:o.metal?.55:.1,roughness:o.metal?.4:.85});
  const mHair=mat(o.hair||0x2a1a10);
  P.mS=mS;P.mC=mC;P.mA=mA;P.mHair=mHair;
  P.legL=new THREE.Group();P.legR=new THREE.Group();
  [[P.legL,-.2],[P.legR,.2]].forEach(([leg,sx])=>{leg.position.set(sx,1,0);leg.add(box(.31,1,.31,mP,0,-.5,0));leg.add(box(.35,.2,.44,mat(0x2a1d14),0,-.92,.06));g.add(leg)});
  P.hip=new THREE.Group();P.hip.position.y=1;g.add(P.hip);
  P.torso=new THREE.Group();P.hip.add(P.torso);
  P.torso.add(box(.82,.95,.46,mC,0,.48,0));
  if(o.armor!==undefined||o.metal)P.torso.add(box(.88,.56,.52,mA,0,.7,0));
  P.torso.add(box(.86,.12,.5,mat(0x3a2410),0,.05,0));
  // رأس بوجه منقوش
  P.head=new THREE.Group();P.head.position.set(0,1.32,0);P.torso.add(P.head);
  const faceC=o.face||faceCanvas(hexStr(o.skin||0xd9a679),{hair:hexStr(o.hair||0x2a1a10),beard:o.beard});
  P.faceTex=texFrom(faceC);
  const faceM=new THREE.MeshStandardMaterial({map:P.faceTex,roughness:.9,metalness:0});P.faceMat=faceM;
  const hs=o.hairStyle||'short';
  const topM=(hs==='bald'||hs==='hood'||o.hat)?mS:mHair;
  const headMesh=new THREE.Mesh(new THREE.BoxGeometry(.54,.58,.54),[mS,mS,topM,mS,faceM,(hs==='bald'||hs==='hood')?mS:mHair]);headMesh.castShadow=true;P.head.add(headMesh);
  if(hs==='short'||hs==='long'||hs==='cap'&&false){P.head.add(box(.58,.12,.58,mHair,0,.3,0));P.head.add(box(.58,.1,.06,mHair,0,.24,.27));P.head.add(box(.06,.34,.5,mHair,-.28,.12,0));P.head.add(box(.06,.34,.5,mHair,.28,.12,0))}
  if(hs==='long'){P.head.add(box(.6,.95,.1,mHair,0,-.15,-.3));P.head.add(box(.07,.7,.4,mHair,-.3,-.05,-.1));P.head.add(box(.07,.7,.4,mHair,.3,-.05,-.1))}
  if(hs==='cap'){P.head.add(box(.6,.16,.6,mat(o.capC||0x6a4a2a),0,.33,0));P.head.add(box(.6,.06,.22,mat(o.capC||0x6a4a2a),0,.27,.36));P.head.add(box(.06,.3,.5,mHair,-.28,.12,0));P.head.add(box(.06,.3,.5,mHair,.28,.12,0));P.head.add(box(.58,.3,.06,mHair,0,.08,-.28))}
  if(hs==='hood'){const hm=mat(o.hoodC||o.cloth||0x4a3a2a);P.head.add(box(.66,.1,.66,hm,0,.34,0));P.head.add(box(.08,.7,.64,hm,-.33,.0,0));P.head.add(box(.08,.7,.64,hm,.33,0,0));P.head.add(box(.66,.7,.08,hm,0,0,-.33))}
  if(o.hat==='witch'){const hm=mat(0x2a1a3a);P.head.add(cyl(.62,.62,.05,12,hm,0,.32,0));const cn=new THREE.Mesh(new THREE.ConeGeometry(.32,.95,8),hm);cn.position.set(0,.82,-.06);cn.rotation.x=-.18;cn.castShadow=true;P.head.add(cn);P.head.add(cyl(.34,.34,.1,10,mat(0xc9a24a),0,.38,0))}
  if(o.hat==='helm'){const hm=mat(0x9aa0a8,{metalness:.6,roughness:.4});P.head.add(box(.62,.34,.62,hm,0,.3,0));P.head.add(box(.64,.5,.08,hm,0,.05,-.3));P.head.add(box(.07,.32,.06,hm,0,.12,.31))}
  [['armR',.57],['armL',-.57]].forEach(([k,sx])=>{const a=new THREE.Group();a.position.set(sx,.88,0);P[k]=a;a.add(box(.24,.82,.24,mC,0,-.4,0));a.add(box(.34,.22,.34,o.metal?mA:mC,0,0,0));a.add(box(.2,.2,.2,mS,0,-.9,0));P.torso.add(a)});
  P.weapon=new THREE.Group();P.weapon.position.set(0,-.9,0);P.armR.add(P.weapon);
  if(o.weapon==='sword'){const s=makeSword(o.swordC||0xcfd6de,o.swordL||1.1);P.weapon.add(s);P.weapon.rotation.x=2.2;P.wobj=s}
  if(o.weapon==='staff'){const s=makeStaff(o.orb||0xb04aff);P.weapon.add(s);P.weapon.position.set(0,-.9,.1);P.wobj=s}
  if(o.weapon==='spear'){const s=makeSpear();P.weapon.add(s);P.wobj=s}
  if(o.weapon==='torch'){const s=makeTorch();P.weapon.add(s);P.wobj=s;P.weapon.rotation.x=.4}
  if(o.shield){const s=new THREE.Group();const d=cyl(.5,.5,.09,12,mat(o.shield,{metalness:.5}),0,0,0);d.rotation.x=Math.PI/2;s.add(d);s.add(sph(.12,mat(0xe8c46a,{metalness:.7}),0,0,.07,6,5));s.position.set(-.05,-.55,.3);P.armL.add(s)}
  if(o.cape){const cp=new THREE.Group();cp.position.set(0,.95,-.27);cp.add(box(.78,1.25,.05,mat(o.cape,{side:THREE.DoubleSide}),0,-.62,0));P.torso.add(cp);P.cape=cp}
  if(o.robe){const rm=mat(o.robe,{side:THREE.DoubleSide});const r=new THREE.Mesh(new THREE.CylinderGeometry(.42,.72,1.3,10,1,true),rm);r.position.y=.68;r.castShadow=true;g.add(r);P.robe=r}
  if(o.pack){const pk=new THREE.Group();pk.add(box(.9,1.1,.55,mat(0x6a4a2a),0,.35,0));pk.add(box(.8,.3,.5,mat(0x7a5a38),0,1.0,0));pk.add(box(.5,.5,.2,mat(0x5a3e22),0,.2,.35));pk.add(cyl(.18,.18,1.0,8,mat(0x8a7a5a),0,1.25,0)).rotation.z=Math.PI/2;pk.position.set(0,.4,-.5);P.torso.add(pk);P.pack=pk}
  g.scale.setScalar(o.scale||1);
  return {g,P};
}
function walkAnim(P,t,amt){
  const s=Math.sin(t)*amt*.9;
  P.legL.rotation.x=s;P.legR.rotation.x=-s;
  if(!P.busy){P.armR.rotation.x=-s*.7-(P.wobj&&P.weapon.rotation.x>1?.35:.05);P.armL.rotation.x=s*.7;P.armR.rotation.z=-.08;P.armL.rotation.z=.08}
  P.hip.position.y=1+Math.abs(Math.sin(t))*.07*amt;
  if(P.cape)P.cape.rotation.x=.1+amt*.3;
}
class Actor{
  constructor(h,x,z,sc){
    this.sc=sc||building;this.g=h.g;this.P=h.P;this.root=new THREE.Group();this.root.add(this.g);this.sc.g.add(this.root);
    this.pos=new THREE.Vector3(x,this.sc.h(x,z),z);this.face=0;this.walk=Math.random()*6;this.spd=0;this.state='stand';this.t=Math.random()*9;
    this.target=null;this.onArrive=null;this.walkSpeed=1.5;this.sy=0;this.name='';this.sc.acts.push(this);this.apply();
  }
  place(x,z,face,y){this.pos.set(x,y!==undefined?y:this.sc.h(x,z),z);if(face!==undefined)this.face=face;this.target=null;this.apply()}
  goto(x,z,spd){return new Promise(res=>{this.target={x,z};this.walkSpeed=spd||2.2;this.onArrive=res})}
  setState(s){
    this.state=s;const P=this.P;
    P.legL.rotation.set(0,0,0);P.legR.rotation.set(0,0,0);
    if(s==='sit'){this.g.position.y=-.5;P.legL.rotation.x=P.legR.rotation.x=-1.45;P.armL.rotation.x=P.armR.rotation.x=-.7}
    else if(s==='lie'){this.g.position.y=.3;this.g.rotation.x=-Math.PI/2;P.armL.rotation.x=P.armR.rotation.x=0}
    else{this.g.position.y=0;this.g.rotation.x=0}
  }
  update(dt){
    this.t+=dt;
    if(this.target){
      const dx=this.target.x-this.pos.x,dz=this.target.z-this.pos.z,d=Math.hypot(dx,dz);
      if(d<.25){this.target=null;this.spd=0;const f=this.onArrive;this.onArrive=null;if(f)f()}
      else{const st=Math.min(this.walkSpeed*dt,d);this.pos.x+=dx/d*st;this.pos.z+=dz/d*st;this.face=lerpAng(this.face,Math.atan2(dx,dz),1-Math.exp(-9*dt));this.spd=this.walkSpeed;this.pos.y=this.sc.h(this.pos.x,this.pos.z)}
    }else this.spd*=.8;
    this.apply(dt);
  }
  apply(dt){
    const P=this.P;this.root.position.copy(this.pos);this.root.position.y+=this.sy;this.root.rotation.y=this.face;
    if(this.state==='stand'){this.walk+=this.spd*(dt||0)*1.5;walkAnim(P,this.walk,clamp(this.spd/2.6,0,1.2));
      if(this.spd<.3){P.hip.position.y=1+Math.sin(this.t*1.6)*.01}}
  }
}
function buildWolf(sc){
  const g=new THREE.Group(),P={};const fur=mat(0x7a7468),dark=mat(0x2a2a2a);
  g.add(box(.7,.65,1.5,fur,0,.9,0));P.head=new THREE.Group();P.head.position.set(0,1.1,.9);g.add(P.head);
  P.head.add(box(.5,.45,.55,fur,0,0,0));P.head.add(box(.26,.22,.4,fur,0,-.07,.42));P.head.add(box(.1,.1,.06,dark,0,-.02,.64));
  for(const s of[-1,1]){const ear=new THREE.Mesh(new THREE.ConeGeometry(.1,.25,4),fur);ear.position.set(s*.17,.3,-.08);P.head.add(ear);const e=box(.07,.05,.04,new THREE.MeshBasicMaterial({color:C(0xffd23a)}),s*.14,.07,.28);e.castShadow=false;P.head.add(e)}
  const tg=new THREE.Group();tg.position.set(0,1.1,-.75);tg.rotation.x=.7;tg.add(box(.18,.18,.7,fur,0,.2,-.4));g.add(tg);P.tail=tg;
  P.legs=[];[[-.25,.55],[.25,.55],[-.25,-.55],[.25,-.55]].forEach(([x,z])=>{const l=new THREE.Group();l.position.set(x,.75,z);l.add(box(.2,.8,.2,fur,0,-.4,0));g.add(l);P.legs.push(l)});
  g.scale.setScalar(.55);return {g,P};
}
function animWolf(P,t,amt){for(let i=0;i<4;i++)P.legs[i].rotation.x=Math.sin(t*1.1+(i%2?Math.PI:0))*.8*amt;P.tail.rotation.z=Math.sin(t*.6)*.3}
function buildHorse(){
  const g=new THREE.Group(),P={};const hm=mat(0x6a4a30),dk=mat(0x2a1a10);
  g.add(box(.9,1,2.4,hm,0,1.7,0));
  P.neck=new THREE.Group();P.neck.position.set(0,2.0,1.1);g.add(P.neck);const nk=box(.45,1.1,.5,hm,0,.5,.2);nk.rotation.x=.5;P.neck.add(nk);
  P.head=new THREE.Group();P.head.position.set(0,1.0,.55);P.neck.add(P.head);P.head.add(box(.4,.5,.95,hm,0,-.1,.2));P.head.add(box(.3,.3,.4,dk,0,-.25,.65));
  for(const s of[-1,1]){const e=new THREE.Mesh(new THREE.ConeGeometry(.07,.25,4),hm);e.position.set(s*.15,.2,-.1);P.head.add(e)}
  P.neck.add(box(.1,.9,.3,dk,0,.55,-.1));
  const tail=box(.15,1,.2,dk,0,1.1,-1.3);tail.rotation.x=.3;g.add(tail);P.tail=tail;
  P.legs=[];[[-.3,.9],[.3,.9],[-.3,-.9],[.3,-.9]].forEach(([x,z])=>{const l=new THREE.Group();l.position.set(x,1.3,z);l.add(box(.24,1.3,.24,hm,0,-.65,0));l.add(box(.26,.2,.3,dk,0,-1.3,0));g.add(l);P.legs.push(l)});
  return {g,P};
}
function buildCart(){
  const g=new THREE.Group(),P={};const wd=mat(0x6a4a2a),wd2=mat(0x4a3220);
  g.add(box(2.6,.2,4.2,wd,0,1.0,0));
  for(const s of[-1,1]){g.add(box(.12,.6,4.2,wd2,s*1.25,1.4,0));}
  g.add(box(2.6,.6,.12,wd2,0,1.4,-2.05));g.add(box(2.6,.5,.12,wd2,0,1.35,2.05));
  const hay=box(2.2,.3,3.2,mat(0xb8a050),0,1.25,-.3);g.add(hay);
  g.add(box(2.4,.5,.9,wd,0,1.45,1.6));
  P.wheels=[];for(const sx of[-1,1])for(const sz of[-1.4,1.4]){const w=new THREE.Group();w.position.set(sx*1.45,.75,sz);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.72,.1,5,14),wd2);rim.rotation.y=Math.PI/2;w.add(rim);
    for(let i=0;i<4;i++){const sp=box(.08,1.4,.1,wd2,0,0,0);sp.rotation.x=i*Math.PI/4;w.add(sp)}
    g.add(w);P.wheels.push(w)}
  g.add(box(.2,.2,3,wd2,0,.95,3.2));
  P.lamp=makeTorch();P.lamp.position.set(1.1,1.9,1.9);P.lamp.scale.setScalar(.8);g.add(P.lamp);
  return {g,P};
}
function ptext(txt,w,h,bg,fg,font){
  const c=mkCanvas(w,h),x=c.getContext('2d');x.fillStyle=bg;x.fillRect(0,0,w,h);x.strokeStyle='#e8c46a';x.lineWidth=8;x.strokeRect(6,6,w-12,h-12);
  x.fillStyle=fg;x.font=font||'bold 56px Cairo,Tahoma,Arial';x.textAlign='center';x.textBaseline='middle';x.direction='rtl';x.fillText(txt,w/2,h/2+4);
  const t=texFrom(c);return t;
}
function signMesh(txt,w,h,bg,fg){const t=ptext(txt,256,Math.round(256*h/w),bg||'#3a2410',fg||'#f3e2b0');const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({map:t,roughness:.9}));return m}
 