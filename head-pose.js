const deg = x => x * 180/Math.PI;
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const delta=(a,b)=>((a-b+540)%360)-180;
const unit=x=>clamp(Number.isFinite(x)?x:0,0,1);
const curve=(v,min,max)=>{const x=clamp((v-min)/(max-min),0,1);return x*x*(3-2*x);};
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
  blinkL:curve(get('eyeBlinkRight'),.15,.66),
  blinkR:curve(get('eyeBlinkLeft'),.15,.66),
  gazeX:clamp((right-left)*2.0,-.85,.85),
  // Shader/Actor vertical screen coordinates grow down, unlike the public Player parameter.
  gazeY:clamp((down-up)*1.8,-.78,.78),
  mouth:clamp(Math.max((get('jawOpen')-.065)*1.9,lips),0,.88)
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
  const rate=!target?20:faster?(v>out[k]?55:34):k==='mouth'?30:20;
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
