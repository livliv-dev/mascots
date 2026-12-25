const deg = x => x * 180/Math.PI;
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const delta=(a,b)=>((a-b+540)%360)-180;
const unit=x=>clamp(Number.isFinite(x)?x:0,0,1);
const curve=(v,min,max)=>{const x=clamp((v-min)/(max-min),0,1);return x*x*(3-2*x);};
const dead=(v,threshold)=>Math.sign(v)*Math.max(0,Math.abs(v)-threshold);
const median=values=>{const n=values.slice().sort((a,b)=>a-b);return n.length?n[Math.floor(n.length/2)]:0;};
const openScore=(samples,key)=>{
 const values=samples.map(x=>x[key]).filter(x=>Number.isFinite(x)&&x<.4);
 return clamp(median(values),0,.34);
};
export function calibrateFace(samples){
 const front=samples.filter(x=>x&&Number.isFinite(x.yaw)&&Number.isFinite(x.pitch));
 if(!front.length)return null;
 const eyes=front.filter(x=>x.rawBlinkL<.40&&x.rawBlinkR<.40);
 return {
  yaw:median(front.map(x=>x.yaw)),pitch:median(front.map(x=>x.pitch)),
  eyeX:clamp(median(eyes.map(x=>x.eyeX)),-.27,.27),
  eyeY:clamp(median(eyes.map(x=>x.eyeY)),-.27,.27),
  restL:openScore(front,'rawBlinkL'),restR:openScore(front,'rawBlinkR')
 };
}
export function createFaceTuner(){
 let blinkL=false,blinkR=false;
 const eye=(value,rest,closed)=>{
  const start=clamp(rest+.105,.21,.43);
  const full=clamp(start+.39,.64,.82);
  const enter=clamp(start+.075,.34,.53),leave=start;
  const latched=closed?value>leave:value>=enter;
  return [latched,latched?curve(value,start,full):0];
 };
 return {
  reset(){blinkL=blinkR=false;},
  tune(raw,base){
   const yaw=Math.abs(delta(raw.yaw,base.yaw));
   const turnNoise=curve(yaw,14,32);
   let l,r;
   [blinkL,l]=eye(raw.rawBlinkL,base.restL,blinkL);
   [blinkR,r]=eye(raw.rawBlinkR,base.restR,blinkR);
   // When far off-axis, an obscured eye can look closed to the detector.
   // Taper only unilateral closes; genuine bilateral blinks still read.
   const mismatch=Math.abs(l-r);
   if(l>r)l-=mismatch*turnNoise*.60;else r-=mismatch*turnNoise*.60;
   const gazeGain=(1-.62*turnNoise)*(1-.8*Math.max(l,r));
   return {...raw,blinkL:l,blinkR:r,
    gazeX:clamp(dead(raw.eyeX-base.eyeX,.09)*1.17,-.47,.47)*gazeGain,
    gazeY:clamp(dead(raw.eyeY-base.eyeY,.12)*.98,-.38,.38)*gazeGain,
    mouth:raw.mouth};
  }
 };
}
export const neutralFace=Object.freeze({blinkL:0,blinkR:0,gazeX:0,gazeY:0,mouth:0});
export function readPose(m,categories=[],landmarks=[]){
 if(!m||m.length<11||![m[2],m[6],m[10]].every(Number.isFinite))return null;
 const scores=new Map(categories.map(c=>[c.categoryName,unit(c.score)]));
 const get=n=>scores.get(n)??0;
 const mean=(a,b)=>(get(a)+get(b))/2;
 const left=mean('eyeLookOutLeft','eyeLookInRight'), right=mean('eyeLookInLeft','eyeLookOutRight');
 const up=mean('eyeLookUpLeft','eyeLookUpRight'), down=mean('eyeLookDownLeft','eyeLookDownRight');
 const gap=(i,j)=>landmarks[i]&&landmarks[j]?Math.hypot(landmarks[i].x-landmarks[j].x,landmarks[i].y-landmarks[j].y):0;
 const faceHeight=gap(10,152), lips=faceHeight>0?clamp((gap(13,14)/faceHeight-.015)*6,0,1):0;
 return {
  yaw:-deg(Math.atan2(-m[2],Math.hypot(m[6],m[10]))),
  pitch:-deg(Math.atan2(m[6],m[10])),
  // Mirrored image: the user's right eyelid moves the model's left eyelid.
  rawBlinkL:get('eyeBlinkRight'),
  rawBlinkR:get('eyeBlinkLeft'),
  eyeX:right-left,
  // Shader/Actor vertical screen coordinates grow down, unlike the public Player parameter.
  eyeY:down-up,
  mouth:clamp(Math.max((get('jawOpen')-.078)*1.75,lips*.93),0,.84)
 };
}
export function drive(g,pose,base){
 if(!g||g.state!=='live'||!pose||!base)return false;
 if(![pose.yaw,pose.pitch,base.yaw,base.pitch].every(Number.isFinite))return false;
 g.show=9;g.idle=0;
 g.go=clamp(delta(pose.yaw,base.yaw)*1.22,-43,43);
 g.up=clamp(delta(pose.pitch,base.pitch),-11,11);
 g.cameraFace=pose;
 return true;
}
export function releaseFace(g){
 if(!g)return;
 g.cameraFace=null;
}
export function smoothFace(current,target,dt){
 const out=current??{...neutralFace,weight:0};
 const gap=clamp(Number.isFinite(dt)?dt:0,0,.08);
 for(const k in neutralFace){
  const faster=k==='blinkL'||k==='blinkR';
  const v=target?.[k]??0;
  const rate=!target?20:faster?(v>out[k]?58:27):k==='mouth'?27:12;
  out[k]+=(v-out[k])*(1-Math.exp(-gap*rate));
 }
 out.weight+=((target?1:0)-out.weight)*(1-Math.exp(-gap*24));
 if(!target&&out.weight<.01)Object.assign(out,neutralFace,{weight:0});
 return out;
}
export function renderFace(stage,face,actor){
 const w=face.weight;if(w<=0)return;
 const p=stage.pose;
 const blend=(a,b)=>(a??0)*(1-w)+b*w;
 p.blinkL=blend(p.blinkL,face.blinkL);
 p.blinkR=blend(p.blinkR,face.blinkR);
 p.gazeX=blend(p.gazeX,face.gazeX);
 p.gazeY=blend(p.gazeY,face.gazeY);
 p.mouth=blend(p.mouth,face.mouth);
 if(actor&&stage.act&&typeof stage.acting==='function'){
  // Koharu's layered FaceMix consumes stage.act (Actor writes it every frame), not Stage pose.
  // Reuse the Stage's own default neutral-mouth weights, then overlay only camera-driven channels.
  const base=stage.acting(),act=stage.act;
  act.shutL=blend(act.shutL,face.blinkL);
  act.shutR=blend(act.shutR,face.blinkR);
  act.gaze=[blend(act.gaze?.[0],face.gazeX*8),blend(act.gaze?.[1],face.gazeY*4)];
  act.mouth=Object.fromEntries(Object.keys({...act.mouth,...base.mouth}).map(k=>[k,blend(act.mouth?.[k],base.mouth[k]??0)]));
 }
}
