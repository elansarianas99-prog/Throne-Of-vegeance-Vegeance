
P3
 · JS
/* ============ مجمّع النسخ (Instancing) ============ */
const IBL={};
const GEO={};
function prismGeo(){
  const p=[-.5,0,-.5,.5,0,-.5,0,1,-.5, -.5,0,.5,0,1,.5,.5,0,.5,
    -.5,0,-.5,0,1,-.5,0,1,.5, -.5,0,-.5,0,1,.5,-.5,0,.5,
    .5,0,-.5,.5,0,.5,0,1,.5, .5,0,-.5,0,1,.5,0,1,-.5,
    -.5,0,-.5,-.5,0,.5,.5,0,.5, -.5,0,-.5,.5,0,.5,.5,0,-.5];
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(p),3));g.computeVertexNormals();return g;
}
function geoFor(t){
  if(GEO[t])return GEO[t];let g;
  if(t==='box'||t==='win'){g=new THREE.BoxGeometry(1,1,1);g.translate(0,.5,0)}
  else if(t==='cyl'){g=new THREE.CylinderGeometry(1,1,1,10);g.translate(0,.5,0)}
  else if(t==='cone'){g=new THREE.ConeGeometry(1,1,8);g.translate(0,.5,0)}
  else if(t==='ico'){g=new THREE.IcosahedronGeometry(1,0)}
  else g=prismGeo();
  return GEO[t]=g;
}
function ib(t,x,y,z,sx,sy,sz,ry,col){(IBL[t]||(IBL[t]=[])).push([x,y,z,sx,sy,sz,ry||0,col])}
let winMatShared=null;
function flushIB(group){
  const d=new THREE.Object3D(),c=new THREE.Color();
  for(const t in IBL){
    const L=IBL[t];if(!L.length)continue;
    const m=t==='win'?(winMatShared||(winMatShared=new THREE.MeshStandardMaterial({color:C(0x40301a),emissive:C(0xffb04a),emissiveIntensity:0,roughness:.7}))):new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88,metalness:.03,flatShading:true,side:t==='prism'?THREE.DoubleSide:THREE.FrontSide});
    const im=new THREE.InstancedMesh(geoFor(t),m,L.length);
    L.forEach((a,i)=>{d.position.set(a[0],a[1],a[2]);d.scale.set(a[3],a[4],a[5]);d.rotation.set(0,a[6],0);d.updateMatrix();im.setMatrixAt(i,d.matrix);if(t!=='win')im.setColorAt(i,c.set(a[7]).convertSRGBToLinear())});
    im.instanceMatrix.needsUpdate=true;im.castShadow=t!=='win';im.receiveShadow=true;im.frustumCulled=false;group.add(im);L.length=0;
  }
}
/* تحويل محلي→عالمي لمبنى مدوَّر */
function wl(x,z,ry){const c=Math.cos(ry),s=Math.sin(ry);return (lx,lz)=>[x+lx*c+lz*s,z-lx*s+lz*c]}
const faceTo=(x,z,tx,tz)=>Math.atan2(tx-x,tz-z);
 
/* ---- مبنى نصف خشبي ---- */
const PLASTER=[0xe6d6b0,0xd9c49a,0xcfb78a,0xe0cfa8,0xc9b08a,0xd8c8a8];
const ROOFS=[0x8a3a2a,0x7a3426,0x6a4a38,0x5a4a44,0x8a4a30,0x4a4a52];
function addHouse(x,z,w,d,floors,ry,o){
  o=o||{};const gy=building.h(x,z),T=wl(x,z,ry),fh=2.7;
  const plaster=o.plaster||pick(PLASTER),beam=o.beam||0x3a2818,roof=o.roof||pick(ROOFS);
  let y=gy;const W0=w,D0=d;let cw=w,cd=d;
  const stoneBase=o.stone;
  for(let f=0;f<floors;f++){
    if(f>0){cw=w+.7;cd=d+.7}
    const col=(f===0&&stoneBase)?0x8a867c:plaster;
    ib('box',x,y,z,cw,fh,cd,ry,col);
    // عوارض
    for(const sx of[-1,1])for(const sz of[-1,1]){const p=T(sx*(cw/2),sz*(cd/2));ib('box',p[0],y,p[1],.28,fh,.28,ry,beam)}
    for(const sz of[-1,1]){const p=T(0,sz*(cd/2));ib('box',p[0],y+fh-.25,p[1],cw+.1,.22,.3,ry,beam)}
    for(const sx of[-1,1]){const p=T(sx*(cw/2),0);ib('box',p[0],y+fh-.25,p[1],.3,.22,cd+.1,ry,beam)}
    if(!(f===0&&stoneBase)){const p=T(0,cd/2);ib('box',p[0],y+.2,p[1],cw,.18,.3,ry,beam);
      const dg=T(-cw*.25,cd/2+.01);const dg2=T(cw*.25,cd/2+.01);ib('box',dg[0],y+.2,dg[1],.18,fh-.4,.3,ry+0,beam);ib('box',dg2[0],y+.2,dg2[1],.18,fh-.4,.3,ry+0,beam)}
    // نوافذ
    const nW=Math.max(1,Math.floor(cw/3));
    for(let k=0;k<nW;k++){const lx=(k-(nW-1)/2)*(cw/nW);if(f===0&&Math.abs(lx)<1.0)continue;
      const p=T(lx,cd/2+.04);ib('win',p[0],y+1.0,p[1],.8,.9,.12,ry,0);const sh=T(lx-.6,cd/2+.06),sh2=T(lx+.6,cd/2+.06);ib('box',sh[0],y+.95,sh[1],.3,1,.1,ry,0x5a3a22);ib('box',sh2[0],y+.95,sh2[1],.3,1,.1,ry,0x5a3a22);
      const pb=T(lx,-cd/2-.04);ib('win',pb[0],y+1.0,pb[1],.8,.9,.12,ry,0)}
    y+=fh;
  }
  // باب
  const dp=T(0,d/2+.05);ib('box',dp[0],gy,dp[1],1.4,2.2,.16,ry,o.door||0x4a2e18);
  const lt=T(0,d/2+.2);ib('box',lt[0],gy+2.2,lt[1],1.8,.25,.35,ry,beam);
  // سقف
  const rh=o.thatch?3.2:2.6+Math.max(0,(cw-6)*.25);const rc=o.thatch?0xb09a50:roof;
  const rp=T(0,0);ib('prism',rp[0],y,rp[1],cw+1.1,rh,cd+1.2,ry+Math.PI/2*0+0,rc);
  // المدخنة
  if(!o.thatch&&Math.random()<.7){const cp=T(cw*.25,0);ib('box',cp[0],y,cp[1],.8,rh+1.2,.8,ry,0x6a6258)}
  obBox(x,z,w+.6,d+.6,ry);
  return {door:T(0,d/2+2.2)};
}
function prismOrient(){}
/* ---- حائط وأبراج ---- */
function addTower(x,z,r,h,roof){const y=building.h(x,z);ib('cyl',x,y-1,z,r,h+1,r,0,0x8f8a7e);ib('cyl',x,y+h,z,r+.5,.8,r+.5,0,0x7a766c);ib('cone',x,y+h+.8,z,r+.8,r*1.6,r+.8,0,roof||0x6a3a2a);addOb(x,z,r+.4)}
/* ============ الأرضية ============ */
function buildGround(sc,size,seg,hfn,colfn){
  const g=new THREE.PlaneGeometry(size,size,seg,seg);g.rotateX(-Math.PI/2);
  const pos=g.attributes.position,col=new Float32Array(pos.count*3),c=new THREE.Color();
  for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),h=hfn(x,z);pos.setY(i,h);colfn(x,z,h,c);c.convertSRGBToLinear();col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b}
  g.setAttribute('color',new THREE.BufferAttribute(col,3));g.computeVertexNormals();
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.96,metalness:0}));m.receiveShadow=true;sc.g.add(m);return m;
}
/* ============ المدينة ============ */
const CITY_R=146;
const CASTLE={x:-92,z:-96};
function cityH(x,z){
  const r=Math.hypot(x,z);
  let h=(fbm(x*.012+3,z*.012+8,4)-.5)*34*smooth(150,300,r);
  const dh=Math.hypot(x-CASTLE.x,z-CASTLE.z);h+=16*(1-smooth(14,52,dh));
  return h;
}
const GUILD={x:-52,z:20,w:20,d:13},TAVERN={x:38,z:26},SMITH={x:-34,z:-38},CATH={x:66,z:-56},HOME={x:0,z:106};
let cityDoors={};
function buildCity(){
  const sc=mkScene('city',{h:cityH,env:{tod:.31,fog:.0032,hemiMul:1,sunMul:1},amb:'city',
    clampFn(p){const r=Math.hypot(p.x,p.z);if(r>CITY_R){p.x*=CITY_R/r;p.z*=CITY_R/r}}});
  building=sc;
  buildGround(sc,700,170,cityH,(x,z,h,c)=>{
    const r=Math.hypot(x,z);const n=vnoise(x*.2,z*.2)*.1+hash2(Math.floor(x/1.5),Math.floor(z/1.5))*.06;
    if(r<CITY_R+4){
      c.set(0x8a8272).lerp(tmpC.set(0x6e6658),vnoise(x*.05,z*.05)).lerp(tmpC2.set(0xa09882),n*3);
      if(r<26){const ring=Math.floor(r/3)%2;c.set(ring?0x9a927f:0x877f6e).lerp(tmpC.set(0xb0a890),n*2)}
      if(vnoise(x*.03+9,z*.03)>.66&&r>40)c.set(0x5a7a3a).lerp(tmpC.set(0x4a6a30),n*4);
    }else{c.set(0x55803a).lerp(tmpC.set(0x3f6a30),vnoise(x*.02,z*.02)).lerp(tmpC.set(0x8a9a45),n);if(h>8)c.lerp(tmpC.set(0x7a7a6a),smooth(8,18,h)*.5)}
  });
  // المنازل
  const reserved=[[0,0,30],[GUILD.x,GUILD.z,24],[TAVERN.x,TAVERN.z,18],[SMITH.x,SMITH.z,16],[CATH.x,CATH.z,30],[CASTLE.x,CASTLE.z,58],[HOME.x,HOME.z,12],[142,0,16]];
  const taken=r=>reserved.some(q=>Math.hypot(r[0]-q[0],r[1]-q[1])<q[2]);
  let count=0;
  for(let r=36;r<=132;r+=11.5){
    const n=Math.floor(TAU*r/13.5);
    for(let i=0;i<n;i++){
      const th=i/n*TAU+rng()*.05;const u=(th/TAU*8)%1;if(u<.07||u>.93)continue;
      const x=Math.cos(th)*r,z=Math.sin(th)*r;if(taken([x,z]))continue;
      if(rng()<.1)continue;
      const w=5.5+rng()*3,d=5.5+rng()*3,fl=r<70?2+Math.floor(rng()*2):1+Math.floor(rng()*2);
      const poor=r>108;
      addHouse(x,z,w,d,poor?1:fl,faceTo(x,z,0,0)+(rng()-.5)*.15,{thatch:poor&&rng()<.7,stone:rng()<.35});count++;
    }
  }
  // النقابة
  {const ry=faceTo(GUILD.x,GUILD.z,0,0);const dd=addHouse(GUILD.x,GUILD.z,GUILD.w,GUILD.d,3,ry,{plaster:0xdcc9a0,stone:true,roof:0x4a4a56,door:0x3a2410});
    const T=wl(GUILD.x,GUILD.z,ry);const door=T(0,GUILD.d/2+3);cityDoors.guild={x:door[0],z:door[1]};
    ib('box',T(0,GUILD.d/2+.2)[0],building.h(GUILD.x,GUILD.z),T(0,GUILD.d/2+.2)[1],5,3.6,.5,ry,0x3a2410);
    const sp=T(-6.5,GUILD.d/2+.9);const sign=signMesh('نقابة المغامرين',4.2,1.5,'#2a1a10','#f3d98a');sign.position.set(sp[0],building.h(GUILD.x,GUILD.z)+5.2,sp[1]);sign.rotation.y=ry;sc.g.add(sign);
    const bp=T(-6.5,GUILD.d/2+.55);ib('box',bp[0],building.h(GUILD.x,GUILD.z)+4.7,bp[1],.15,.15,.8,ry,0x222222);
    for(const sx of[-1,1]){const p=T(sx*8.6,GUILD.d/2+.3);ib('box',p[0],building.h(GUILD.x,GUILD.z)+1,p[1],.12,5,1.2,ry,sx>0?0x8a1e1e:0x1e3a8a)}}
  // النزل
  {const ry=faceTo(TAVERN.x,TAVERN.z,0,0);addHouse(TAVERN.x,TAVERN.z,13,10,2,ry,{plaster:0xe0cfa8,roof:0x8a3a2a});const T=wl(TAVERN.x,TAVERN.z,ry),p=T(-3.5,5.8);const s=signMesh('نزل الغراب',2.6,1,'#4a2a14','#f3d98a');s.position.set(p[0],building.h(TAVERN.x,TAVERN.z)+3.6,p[1]);s.rotation.y=ry;sc.g.add(s)}
  // الحدّاد
  {const ry=faceTo(SMITH.x,SMITH.z,0,0);addHouse(SMITH.x,SMITH.z,10,8,1,ry,{plaster:0xb8a888,stone:true,roof:0x5a4a44});const T=wl(SMITH.x,SMITH.z,ry);const fp=T(0,7);const y=building.h(fp[0],fp[1]);
    ib('box',fp[0],y,fp[1],2,1,2,0,0x4a4640);const fire=new THREE.Mesh(new THREE.ConeGeometry(.5,.9,6),new THREE.MeshBasicMaterial({color:C(0xff7a2a)}));fire.position.set(fp[0],y+1.4,fp[1]);sc.g.add(fire);sc.fires=[fire];
    const L=new THREE.PointLight(C(0xff7a2a),1.4,20,1.6);L.position.set(fp[0],y+2,fp[1]);sc.g.add(L);sc.lights.push(L);ib('box',T(3,7)[0],y,T(3,7)[1],1,.9,1.4,ry,0x333333)}
  // الكاتدرائية
  {const ry=faceTo(CATH.x,CATH.z,0,0),T=wl(CATH.x,CATH.z,ry),y=building.h(CATH.x,CATH.z);
    ib('box',CATH.x,y,CATH.z,16,16,26,ry,0xb0aaa0);const rp=T(0,0);ib('prism',rp[0],y+16,rp[1],18,8,27,ry,0x4a4a54);
    const tw=T(0,13+3);ib('box',tw[0],y,tw[1],9,36,9,ry,0xb8b2a8);ib('box',tw[0],y+36,tw[1],10,1,10,ry,0x8a867c);ib('cone',tw[0],y+37,tw[1],6.5,17,6.5,ry,0x3a4a5a);
    for(const sx of[-1,1])for(const k of[-8,0,8]){const p=T(sx*8.8,k);ib('box',p[0],y,p[1],1.6,12,2,ry,0x9a948a)}
    const dp=T(0,13.1);ib('box',dp[0],y,dp[1],4,6.5,.4,ry,0x3a2410);const wp=T(0,13.15);ib('win',wp[0],y+8,wp[1],3.4,5,.2,ry,0);
    obBox(CATH.x,CATH.z,17,27,ry);const tw2=T(0,16);addOb(tw2[0],tw2[1],5.2)}
  // القلعة
  {const cx=CASTLE.x,cz=CASTLE.z,y=cityH(cx,cz);
    ib('box',cx,y,cz,22,30,22,0,0x8f8a7e);ib('box',cx,y+30,cz,24,1.2,24,0,0x77726a);
    for(let i=0;i<12;i++){const a=i/12*TAU;ib('box',cx+Math.cos(a)*11.5,y+31,cz+Math.sin(a)*11.5,2,1.6,2,0,0x8f8a7e)}
    obBox(cx,cz,23,23,0);
    for(const [sx,sz] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const tx=cx+sx*28,tz=cz+sz*28;addTower(tx,tz,5,26,0x8a3a2a)}
    for(let i=0;i<4;i++){const a=i*Math.PI/2;const l=56;const wx=cx+Math.cos(a)*28,wz=cz+Math.sin(a)*28;const horiz=i%2===0;
      ib('box',wx,cityH(wx,wz)-1,wz,horiz?3.2:l,15,horiz?l:3.2,0,0x8a867c);if(i!==0)obBox(wx,wz,horiz?3.2:l,horiz?l:3.2,0);else{obBox(wx,cz-19,3.2,18,0);obBox(wx,cz+19,3.2,18,0)}}
    const fp=building.h(cx,cz)+34;for(const s of[-1,1])ib('box',cx+s*5,y+34,cz,.2,6,1.6,0,s>0?0x8a1e1e:0xe8c46a);
    // طريق الصعود (بوابة القلعة شرقاً)
  }
  // منزل اللاعب
  {const ry=faceTo(HOME.x,HOME.z,0,0);const r=addHouse(HOME.x,HOME.z,6,5,1,ry,{thatch:true,plaster:0xc8b08a,roof:0xb09a50,door:0x5a3a22});cityDoors.home={x:r.door[0],z:r.door[1]};
    // سياج وحديقة
    for(let i=-4;i<=4;i++){ib('box',HOME.x+i*1.3,building.h(HOME.x+i*1.3,HOME.z+6),HOME.z+6,.15,.9,.15,0,0x5a3e22)}
    ib('box',HOME.x,building.h(HOME.x,HOME.z+6)+.7,HOME.z+6,10,.12,.1,0,0x5a3e22)}
  // الساحة: بئر + مظلات
  {const wy=building.h(0,0);ib('cyl',0,wy,0,2.2,1,2.2,0,0x8a867c);ib('cyl',0,wy+.9,0,1.7,.15,1.7,0,0x2a5a7a);
    for(const s of[-1,1]){ib('box',s*1.9,wy,0,.25,3.6,.25,0,0x4a3220)}ib('prism',0,wy+3.6,0,5,1.4,2.2,0,0x7a3426);addOb(0,0,2.6);
    for(let i=0;i<8;i++){const a=i/8*TAU+.2,r=19;const x=Math.cos(a)*r,z=Math.sin(a)*r;const y=building.h(x,z);const col=pick([0xa83232,0x2e5a8a,0xc89a2a,0x3a7a4a,0x8a3a7a]);
      for(const sx of[-1,1])for(const sz of[-1,1]){const p=wl(x,z,a+Math.PI/2)(sx*1.4,sz*1);ib('box',p[0],y,p[1],.12,2.4,.12,0,0x4a3220)}
      ib('prism',x,y+2.4,z,3.3,.9,2.4,a+Math.PI/2,col);ib('box',x,y,z,2.6,.9,1.2,a+Math.PI/2,0x7a5a38);obBox(x,z,3,2.4,a+Math.PI/2);
      for(let k=0;k<3;k++)ib('box',x+Math.cos(a+1.57)*(k-1)*.7,y+.9,z+Math.sin(a+1.57)*(k-1)*.7,.4,.3,.4,0,pick([0xc84a3a,0xe8c84a,0x7ab040]))}
    for(let i=0;i<30;i++){const a=rng()*TAU,r=8+rng()*100;const x=Math.cos(a)*r,z=Math.sin(a)*r;if(taken([x,z])&&r<35)continue;const y=building.h(x,z);if(rng()<.5){ib('cyl',x,y,z,.45,.95,.45,0,0x6a4a2a)}else ib('box',x,y,z,.9,.9,.9,rng()*3,0x7a5a38);addOb(x,z,.6)}}
  // الأسوار
  const GATE_A=.0;const N=96;
  for(let i=0;i<N;i++){
    const a=(i+.5)/N*TAU;let da=Math.abs(angDiff(a,GATE_A));if(da<.075)continue;
    const x=Math.cos(a)*CITY_R,z=Math.sin(a)*CITY_R,len=TAU*CITY_R/N*1.06,ry=-a+Math.PI/2;
    ib('box',x,cityH(x,z)-1,z,len,11,3.4,ry,0x948e82);
    for(let k=-1;k<=1;k+=1){const p=wl(x,z,ry)(k*len*.33,0);ib('box',p[0],cityH(x,z)+10,p[1],len*.2,1.5,1.2,ry,0x948e82)}
    addOb(x,z,3.6);
    if(i%8===4){addTower(Math.cos(a)*(CITY_R+1),Math.sin(a)*(CITY_R+1),4.6,15,0x6a3a2a)}
  }
  for(const s of[-1,1]){const a=s*.095;addTower(Math.cos(a)*CITY_R,Math.sin(a)*CITY_R,5.4,19,0x8a3a2a)}
  ib('box',CITY_R,cityH(CITY_R,0)+8,0,3.6,2.8,14,0,0x8a867c);
  for(const s of[-1,1])ib('box',CITY_R+1,cityH(CITY_R,0),s*6.5,.8,8,.8,0,0x4a3220);
  // أعلام
  for(let i=0;i<14;i++){const a=rng()*TAU,r=30+rng()*100;const x=Math.cos(a)*r,z=Math.sin(a)*r;if(taken([x,z]))continue;const y=building.h(x,z);ib('box',x,y,z,.12,5,.12,0,0x3a2a1a);ib('box',x+.5,y+3.6,z,1,1.4,.05,a,pick([0x8a1e1e,0x1e3a8a,0xc89a2a]))}
  // أشجار خارجية
  const treeL=[];for(let i=0;i<700;i++){const a=rng()*TAU,r=CITY_R+10+rng()*220;const x=Math.cos(a)*r,z=Math.sin(a)*r;if(Math.abs(angDiff(a,0))<.12&&r<260)continue;treeL.push([x,z,.8+rng()*1.1])}
  treeL.forEach(([x,z,s])=>{const y=cityH(x,z);ib('cyl',x,y-.3,z,.35*s,3.2*s,.35*s,0,0x5a3e22);if(rng()<.55)ib('cone',x,y+2.5*s,z,2.2*s,6*s,2.2*s,0,pick([0x2f6b34,0x3a7a3a,0x275a2e]));else ib('ico',x,y+4.5*s,z,2.4*s,2.1*s,2.4*s,0,pick([0x4a8a3a,0x5a9a40,0x6a8a30]))});
  // حقول
  for(let i=0;i<10;i++){const a=(i-5)*.09+Math.PI*.0,r=CITY_R+30+rng()*40;const x=Math.cos(a+.5)*r,z=Math.sin(a+.5)*r;ib('box',x,cityH(x,z)+.04,z,18,.1,12,a,pick([0xc8b04a,0x7a9a3a,0xa8984a]))}
  // طريق البوابة
  for(let x=CITY_R;x<CITY_R+260;x+=6)ib('box',x,cityH(x,0)+.06,Math.sin(x*.03)*3,6.5,.08,5.5,0,0x8a7a5a);
  flushIB(sc.g);
  // شخصيات المدينة
  const clothes=[0x7a5a3a,0x4a6a4a,0x8a4a3a,0x5a5a7a,0x7a6a4a,0x6a3a4a];
  const mk=(sk,cl)=>buildHuman({skin:pick([0xe0b088,0xc99a6a,0xb98a5a,0xd9a679]),cloth:cl||pick(clothes),pants:pick([0x4a3a2a,0x3a3028]),hair:pick([0x2a1a10,0x4a3220,0x1a1a1a,0x8a6a3a]),hairStyle:pick(['short','short','long','cap','bald']),capC:pick([0x6a4a2a,0x4a5a6a]),beard:Math.random()<.3});
  sc.folk=[];
  for(let i=0;i<16;i++){const a=rng()*TAU,r=10+rng()*105;const x=Math.cos(a)*r,z=Math.sin(a)*r;if(taken([x,z])&&r>30)continue;const act=new Actor(mk(),x,z,sc);act.face=rng()*TAU;sc.folk.push(act);folkWander(act,sc)}
  // حرّاس
  const spots=[[CITY_R-8,10],[CITY_R-8,-10],[HOME.x+8,HOME.z-20],[18,-8]];
  spots.forEach(([x,z],i)=>{const g=new Actor(buildHuman({skin:0xd9a679,cloth:0x3a4a7a,pants:0x3a3a40,armor:0x8a8f98,metal:true,hat:'helm',weapon:'spear'}),x,z,sc);g.face=faceTo(x,z,0,0);g.P.armR.rotation.x=-.15;g.P.busy=true;sc.folk.push(g)});
  // شخصيات تتحدث
  const talkers=[
    [8,-14,'الخبّاز',['خبز طازج! خبز طازج! رغيف بنحاسة واحدة!','سمعتُ أن نقابة المغامرين تبحث عن دماء جديدة.']],
    [-14,10,'العجوز',['كان الأطلس مسالماً قبل أن تكثر الذئاب والأشرار.','المدينة جميلة ولكن احذر من الغرباء الذين يبتسمون كثيراً.']],
    [16,16,'طفلة',['هل رأيت الفارس؟ مرّ من هنا صباحاً بخيله الأبيض!','أنا أريد أن أصير ساحرة عندما أكبر!']],
    [-8,28,'تاجر',['أقمشة من الشرق، توابل من الجنوب! تفضّل!','النقابة؟ جهة الغرب، المبنى الكبير ذو الراية الحمراء والزرقاء.']]
  ];
  talkers.forEach(([x,z,nm,lines])=>{const a=new Actor(mk(),x,z,sc);a.name=nm;a.face=faceTo(x,z,0,0);addOb(x,z,.6);sc.ints.push({x,z,r:3,label:'تحدّث إلى '+nm,fn:()=>talkLines(a,nm,lines)});sc.folk.push(a)});
  sc.ints.push({x:cityDoors.home.x,z:cityDoors.home.z,r:3,label:'ادخل بيتك',fn:()=>enterScene('house')});
  sc.ints.push({x:cityDoors.guild.x,z:cityDoors.guild.z,r:3.4,label:'ادخل نقابة المغامرين',fn:()=>enterScene('guild')});
  return sc;
}
async function folkWander(a,sc){
  while(true){
    await sleep(rand(800,4500));
    if(!a.root.parent)return;
    const ang=rng()*TAU,r=12+rng()*100;let x=Math.cos(ang)*r,z=Math.sin(ang)*r;
    const p={x,z};collide2(p,sc);
    await a.goto(p.x,p.z,rand(1.2,1.9));
  }
}
function collide2(p,sc){const save=cur;cur=sc;collide(p,.6);cur=save}
/* ============ داخل البيت ============ */
function furnBox(sc,w,h,d,col,x,y,z,ry){const m=box(w,h,d,mat(col),x,y+h/2,z);if(ry)m.rotation.y=ry;sc.g.add(m);return m}
function buildRoomShell(sc,w,d,h,floorC,wallC,beamC){
  const hx=w/2,hz=d/2;
  sc.g.add(box(w+1,.4,d+1,mat(floorC),0,-.2,0));
  const wm=mat(wallC);
  sc.g.add(box(w+.8,h,.4,wm,0,h/2,-hz-.2));sc.g.add(box(w+.8,h,.4,wm,0,h/2,hz+.2));
  sc.g.add(box(.4,h,d,wm,-hx-.2,h/2,0));sc.g.add(box(.4,h,d,wm,hx+.2,h/2,0));
  sc.g.add(box(w+1,.3,d+1,mat(beamC),0,h+.15,0));
  for(let x=-hx+1;x<=hx-.5;x+=Math.max(2,w/5))sc.g.add(box(.3,.35,d,mat(beamC),x,h-.15,0));
  for(const sx of[-1,1])for(const sz of[-1,1])sc.g.add(box(.35,h,.35,mat(beamC),sx*(hx-.1),h/2,sz*(hz-.1)));
  sc.bounds=[-hx+.3,hx-.3,-hz+.3,hz-.3];
}
function buildHouseInterior(){
  const sc=mkScene('house',{indoor:true,env:{tod:.28,fog:.0,hemiMul:.55,sunMul:0},amb:'morning'});building=sc;
  buildRoomShell(sc,8,6,3.2,0x6a4a2a,0xcdb98f,0x4a3220);
  const hx=4,hz=3;
  // سرير
  furnBox(sc,2.2,.5,1.2,0x5a3e22,-2.8,0,-2.2);furnBox(sc,2.0,.25,1.05,0xa89878,-2.8,.5,-2.2);furnBox(sc,.7,.2,.9,0xd8d0b8,-3.5,.75,-2.2);furnBox(sc,1.2,.18,1.05,0x7a3a2a,-2.4,.75,-2.2);addOb(-2.8,-2.2,.9);addOb(-2.2,-2.2,.7);
  // طاولة وكراسي
  furnBox(sc,1.8,.12,1.0,0x7a5a38,2,.8,.4);for(const sx of[-1,1])for(const sz of[-1,1])furnBox(sc,.12,.8,.12,0x5a3e22,2+sx*.8,0,.4+sz*.4);addOb(2,.4,.85);
  furnBox(sc,.5,.45,.5,0x6a4a2a,2.9,0,.4);furnBox(sc,.5,.45,.5,0x6a4a2a,1.1,0,1.3);furnBox(sc,.3,.1,.3,0xb8a888,1.7,.92,.4);
  // موقد
  furnBox(sc,2.2,1.4,.9,0x6a665e,0,0,-hz+.6);furnBox(sc,1.2,.7,.4,0x1a1210,0,.1,-hz+.9);addOb(0,-hz+.7,1.1);
  const fire=new THREE.Mesh(new THREE.ConeGeometry(.28,.6,6),new THREE.MeshBasicMaterial({color:C(0xff8a2a)}));fire.position.set(0,.5,-hz+.95);sc.g.add(fire);sc.fires=[fire];
  const fl=new THREE.PointLight(C(0xff8a3a),1.8,12,1.5);fl.position.set(0,1.2,-hz+1.4);sc.g.add(fl);sc.fireL=fl;sc.lights.push(fl);
  // نافذة صباحية
  const win=box(.1,1.2,1.4,new THREE.MeshStandardMaterial({color:C(0xcfe4ff),emissive:C(0xbfdcff),emissiveIntensity:1.4}),hx-.02,1.8,-.5);win.castShadow=false;sc.g.add(win);
  sc.g.add(box(.14,.08,1.6,mat(0x4a3220),hx-.04,2.45,-.5));sc.g.add(box(.14,.08,1.6,mat(0x4a3220),hx-.04,1.15,-.5));
  const wl2=new THREE.PointLight(C(0xcfe0ff),1.5,14,1.4);wl2.position.set(hx-1,1.9,-.5);sc.g.add(wl2);sc.lights.push(wl2);
  // رفوف ودلو
  furnBox(sc,1.6,.1,.4,0x5a3e22,-hx+.5,1.6,1.2);furnBox(sc,.4,.4,.4,0x8a6a3a,-hx+.5,1.7,1.2);furnBox(sc,.5,.5,.5,0x5a4a30,-hx+.6,0,2.2);addOb(-hx+.6,2.2,.4);
  // باب
  const door=box(1.4,2.3,.12,mat(0x4a2e18),0,1.15,hz-.02);sc.g.add(door);
  sc.ints.push({x:0,z:hz-.9,r:1.6,label:'اخرج من البيت',fn:()=>exitHouse()});
  sc.bed={x:-2.8,z:-2.2};sc.ready=true;return sc;
}
/* ============ داخل النقابة ============ */
function buildGuildInterior(){
  const sc=mkScene('guild',{indoor:true,env:{tod:.3,fog:.0,hemiMul:.7,sunMul:0},amb:null});building=sc;
  buildRoomShell(sc,24,18,7.5,0x6a5a46,0xc9b58f,0x3a2616);
  const hx=12,hz=9;
  // أعمدة
  for(const x of[-6,6])for(const z of[-3,3]){sc.g.add(cyl(.45,.5,7.5,8,mat(0x5a4028),x,3.75,z));addOb(x,z,.6)}
  // مدفأة كبيرة (شرق)
  furnBox(sc,.9,3.4,5,0x7a766c,hx-.6,0,0);furnBox(sc,.5,1.6,3,0x1a1210,hx-.4,.1,0);addOb(hx-1,0,2.4);
  const fire=new THREE.Mesh(new THREE.ConeGeometry(.5,1,6),new THREE.MeshBasicMaterial({color:C(0xff8a2a)}));fire.position.set(hx-1.2,.7,0);sc.g.add(fire);sc.fires=[fire];
  const fl=new THREE.PointLight(C(0xff8a3a),2,22,1.4);fl.position.set(hx-2.2,1.5,0);sc.g.add(fl);sc.fireL=fl;sc.lights.push(fl);
  // ثريات
  for(const [x,z] of [[-5,-3],[5,-3],[0,4]]){const ch=new THREE.Group();ch.add(cyl(1.1,1.1,.12,10,mat(0x2a2a2a),0,0,0));for(let i=0;i<6;i++){const a=i/6*TAU;const f=new THREE.Mesh(new THREE.ConeGeometry(.07,.2,5),new THREE.MeshBasicMaterial({color:C(0xffc060)}));f.position.set(Math.cos(a)*1,.18,Math.sin(a)*1);ch.add(f)}
    ch.position.set(x,5.4,z);sc.g.add(ch);const L=new THREE.PointLight(C(0xffb060),1.3,18,1.5);L.position.set(x,5.2,z);sc.g.add(L);sc.lights.push(L);
    sc.g.add(cyl(.02,.02,2.2,4,mat(0x222222),x,6.5,z))}
  // طاولات
  const table=(x,z,w,ry)=>{furnBox(sc,w,.12,1.3,0x7a5a38,x,.85,z,ry);for(const sx of[-1,1])furnBox(sc,.14,.85,1.1,0x5a3e22,x+sx*(w/2-.3),0,z);addOb(x,z,w/2*.8);
    furnBox(sc,w,.12,.4,0x6a4a2a,x,.5,z+1.1);furnBox(sc,w,.12,.4,0x6a4a2a,x,.5,z-1.1);for(let k=0;k<3;k++)furnBox(sc,.3,.3,.3,0xb8a888,x-w/3+k*w/3,.97,z)};
  table(-6,-5,4.4);table(6,-6,4.4);table(7,5,3.6);
  // مكتب الاستقبال
  furnBox(sc,6,1.1,1.2,0x5a3e22,-3,0,-7.2);furnBox(sc,6.2,.1,1.4,0x7a5a38,-3,1.1,-7.2);obBox(-3,-7.2,6.2,1.4,0,sc);
  // لوحة المهام
  furnBox(sc,3.6,2.4,.25,0x6a4a2a,-hx+.4,1,2);const bd=sc.g.children[sc.g.children.length-1];bd.rotation.y=Math.PI/2;bd.position.x=-hx+.5;
  for(let i=0;i<9;i++){const p=box(.5,.7,.03,mat(pick([0xe8dcb8,0xd8c898])),-hx+.7,1.2+Math.floor(i/3)*.6,.7+(i%3)*.9);sc.g.add(p)}
  // رايات
  for(const z of[-6,0,6]){sc.g.add(box(.08,3,1.3,mat(z===0?0x8a1e1e:0x1e3a8a),-hx+.3,4.3,z))}
  const sw=signMesh('نقابة المغامرين',5,1.3,'#2a1a10','#f3d98a');sw.position.set(0,5.4,-hz+.35);sc.g.add(sw);
  // خريطة على الجدار
  const mp=new THREE.Mesh(new THREE.PlaneGeometry(3,2),new THREE.MeshStandardMaterial({color:C(0xd8c38a),roughness:1}));mp.position.set(6,3,-hz+.22);sc.g.add(mp);
  // الباب
  sc.g.add(box(3,3.4,.14,mat(0x3a2410),0,1.7,hz-.02));
  sc.ints.push({x:0,z:hz-1.2,r:1.8,label:'اخرج إلى الساحة',fn:()=>exitGuild()});
  sc.ready=true;return sc;
}
/* ============ طريق الليل ============ */
const roadZ=x=>Math.sin(x*.02)*14+Math.sin(x*.007+1)*20;
function buildRoad(){
  const sc=mkScene('road',{h:()=>0,env:{tod:.88,fog:.006,hemiMul:2.0,sunMul:2.4},amb:'night'});building=sc;
  buildGround(sc,900,90,(x,z)=>0,(x,z,h,c)=>{const dz=Math.abs(z-roadZ(x));c.set(0x2c4026).lerp(tmpC.set(0x1c3020),vnoise(x*.05,z*.05));if(dz<4.2)c.set(0x6a5a44).lerp(tmpC.set(0x544634),vnoise(x*.3,z*.3));});
  for(let i=0;i<520;i++){const x=-30+rng()*520,side=rng()<.5?-1:1;const z=roadZ(x)+side*(9+rng()*60);const s=.9+rng()*1.3;ib('cyl',x,-.3,z,.35*s,3*s,.35*s,0,0x3a2a1c);ib('cone',x,2.2*s,z,2.3*s,6.5*s,2.3*s,0,pick([0x1a3a26,0x14301f,0x1f4a2a]));ib('cone',x,5*s,z,1.7*s,5*s,1.7*s,0,0x1a3a26)}
  for(let i=0;i<60;i++){const x=rng()*460,z=roadZ(x)+(rng()<.5?-1:1)*(5+rng()*5);ib('ico',x,.3,z,.5+rng()*.8,.4+rng()*.5,.5+rng()*.8,rng()*3,0x5a5a56)}
  flushIB(sc.g);return sc;
}
/* ============ الكهف ============ */
const PIT={x:4,z:-28,r:10};
function caveH(x,z){
  let h=(fbm(x*.04+5,z*.04+2,4)-.5)*3.2;
  const d=Math.hypot(x-PIT.x,z-PIT.z);h-=15*(1-smooth(2.5,PIT.r,d));
  const cl=Math.max(0,-z-70);h+=Math.min(cl*1.6,30)*smooth(-62,-76,z)*0+smooth(-60,-74,z)*28;
  h+=Math.abs(x)>30?smooth(30,70,Math.abs(x))*16:0;
  return h;
}
function buildCave(){
  const sc=mkScene('cave',{h:caveH,env:{tod:.9,fog:.012,hemiMul:2.2,sunMul:2.6},amb:'night',bounds:[-50,50,-72,66]});building=sc;
  buildGround(sc,260,170,caveH,(x,z,h,c)=>{const d=Math.hypot(x-PIT.x,z-PIT.z);c.set(0x2b3a24).lerp(tmpC.set(0x1c2a1a),vnoise(x*.06,z*.06));if(Math.abs(x)<2.2+Math.sin(z*.1))c.set(0x4a4030);if(d<PIT.r+1)c.lerp(tmpC.set(0x2a2018),smooth(PIT.r+1,3,d));if(z<-62)c.set(0x4a4640).lerp(tmpC.set(0x35322e),vnoise(x*.1,z*.1));if(h>12)c.lerp(tmpC.set(0x4a4640),smooth(12,24,h))});
  for(let i=0;i<260;i++){const x=-55+rng()*110,z=-62+rng()*128;const d=Math.hypot(x-PIT.x,z-PIT.z);if(d<PIT.r+4||Math.abs(x)<3.5)continue;const s=.8+rng()*1.4;const y=caveH(x,z);ib('cyl',x,y-.3,z,.35*s,3*s,.35*s,0,0x3a2a1c);ib('cone',x,y+2.2*s,z,2.3*s,6.5*s,2.3*s,0,pick([0x1a3a26,0x14301f,0x1f4a2a]));ib('cone',x,y+5*s,z,1.7*s,5*s,1.7*s,0,0x1a3a26);addOb(x,z,.5*s)}
  for(let i=0;i<30;i++){const x=-45+rng()*90,z=-60+rng()*120;const d=Math.hypot(x-PIT.x,z-PIT.z);if(d<PIT.r+2||Math.abs(x)<3)continue;ib('ico',x,caveH(x,z)+.2,z,.6+rng()*1.2,.5+rng()*.9,.6+rng()*1.2,rng()*3,0x5a5a56);addOb(x,z,.9)}
  // فم الكهف
  const cy=caveH(0,-72);ib('box',-9,cy-4,-76,10,22,12,0,0x4a463f);ib('box',9,cy-4,-76,10,22,12,0,0x4a463f);ib('box',0,cy+12,-76,28,10,12,0,0x4a463f);
  const dark=box(8,12,3,new THREE.MeshBasicMaterial({color:0x000000}),0,cy+5.5,-80);sc.g.add(dark);
  const glow=new THREE.PointLight(C(0xaa3322),2.2,26,1.6);glow.position.set(0,cy+4,-70);sc.g.add(glow);sc.lights.push(glow);sc.caveGlow=glow;
  // حافة الحفرة: عظام وأخشاب
  for(let i=0;i<14;i++){const a=rng()*TAU,r=PIT.r-1+rng()*3;ib('box',PIT.x+Math.cos(a)*r,caveH(PIT.x+Math.cos(a)*r,PIT.z+Math.sin(a)*r)+.2,PIT.z+Math.sin(a)*r,.2,.2,1.4+rng(),rng()*3,0x8a7a5a)}
  for(let i=0;i<12;i++){const a=rng()*TAU,r=2+rng()*5;const x=PIT.x+Math.cos(a)*r,z=PIT.z+Math.sin(a)*r;ib('cone',x,caveH(x,z),z,.18,1.6+rng(),.18,0,0x6a5a44);}
  flushIB(sc.g);
  addOb(0,-69,0.1);
  return sc;
}
/* ============ منصّة صناعة الشخصية ============ */
function buildStage(){
  const sc=mkScene('stage',{h:()=>0,env:{tod:.36,fog:.01,hemiMul:1.2,sunMul:1},amb:null});building=sc;
  buildGround(sc,200,20,()=>0,(x,z,h,c)=>{c.set(0x5a7a3a).lerp(tmpC.set(0x6a8a44),vnoise(x*.2,z*.2))});
  sc.g.add(cyl(2.2,2.4,.3,24,mat(0x8a867c),0,.1,0));
  for(let i=0;i<24;i++){const a=rng()*TAU,r=8+rng()*30;ib('cyl',Math.cos(a)*r,0,Math.sin(a)*r,.4,3,.4,0,0x5a3e22);ib('cone',Math.cos(a)*r,2.4,Math.sin(a)*r,2,5,2,0,0x3a7a3a)}
  flushIB(sc.g);return sc;
}
 