import { readPose, drive } from './head-pose.js';
const labels = {
 en: ['Enable head tracking','Stop head tracking','Recenter','☆ Star Player on GitHub','Drag in any direction, or use your camera. Camera frames stay on your device.','Starting camera and face model…','Move into the camera frame.','Head tracking on. Turn or nod.','Camera not available. You can still drag to look around.'],
 ja: ['顔トラッキングをオン','顔トラッキングをオフ','正面を再設定','☆ GitHub でスター','上下左右にドラッグで向きを変更。カメラ映像は端末内で処理します。','カメラと顔認識を準備中…','カメラに顔を映してください。','トラッキング中。顔を動かしてみて。','カメラを使えません。ドラッグで操作できます。'],
 zh: ['开启头部追踪','关闭头部追踪','校准正面','☆ 在 GitHub 给 Player 点 Star','上下左右都可以拖，也可以开启头捕。画面仅在你的设备上处理。','正在加载摄像头和追踪模型…','请让脸进入画面。','头捕已开启，试着转头或点头。','摄像头不可用，仍可以拖动角色。']
};
const button=document.querySelector('#start-head'), center=document.querySelector('#center-head'), star=document.querySelector('#star-player'), status=document.querySelector('#head-status'), video=document.querySelector('#head-preview');
const clamp=(x,l)=>Math.max(-l,Math.min(l,x));
const cdn='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';
let mode=0, stream=null, model=null, frame=0, base=null, latest=null, version=0;
const active=()=>window.girls?.find(g=>g.id===document.querySelector('.pair').dataset.on && g.state==='live');
function update(){const l=labels[document.documentElement.lang.slice(0,2)]||labels.en; button.textContent=mode===2||mode===3?l[1]:l[0];button.disabled=mode===1;button.setAttribute('aria-pressed',String(mode===2||mode===3));center.textContent=l[2];center.hidden=mode!==2&&mode!==3;star.textContent=l[3];status.textContent=l[4+mode];}
document.querySelectorAll('[data-lang]').forEach(b=>b.addEventListener('click',()=>queueMicrotask(update)));
function stop(next=0){version++;cancelAnimationFrame(frame);stream?.getTracks().forEach(t=>t.stop());stream=null;video.pause();video.srcObject=null;video.hidden=true;base=latest=null;for(const g of window.girls||[]){if(g.state==='live'){g.go=0;g.up=0;g.idle=0;}}mode=next;update();}
async function begin(){
 const ticket=++version;mode=1;update();
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('camera unavailable');
  const s=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:480},height:{ideal:360}}});
  if(ticket!==version){s.getTracks().forEach(t=>t.stop());return;}
  stream=s; video.srcObject=s; await video.play();
  if(!model){const {FaceLandmarker,FilesetResolver}=await import(cdn+'/vision_bundle.mjs'); const wasm=await FilesetResolver.forVisionTasks(cdn+'/wasm'); model=await FaceLandmarker.createFromOptions(wasm,{baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',delegate:'CPU'},runningMode:'VIDEO',numFaces:1,outputFacialTransformationMatrixes:true});}
  if(ticket!==version)return;
  video.hidden=false; mode=2;update();
  s.getVideoTracks()[0]?.addEventListener('ended',()=>{if(ticket===version)stop(4);},{once:true});
  let lastAt=0, lastVideo=-1, missing=0;
  function tick(now){
   if(ticket!==version)return;
   if(now-lastAt>=50 && video.readyState>=2 && video.currentTime!==lastVideo){
    lastAt=now;lastVideo=video.currentTime;
    try{
     const m=model.detectForVideo(video,now).facialTransformationMatrixes?.[0]?.data;
     const g=active();
     if(m){latest=readPose(m);base??=latest;missing=0;drive(g,latest,base);if(mode!==3){mode=3;update();}}
     else if(++missing>6){if(g){g.go*=0.8;g.up*=0.8;g.idle=0;}if(mode!==2){mode=2;update();}}
    } catch {stop(4);return;}
   }
   frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
 }catch{if(ticket===version)stop(4);}
}
button.addEventListener('click',()=>{if(mode===2||mode===3)stop();else if(mode!==1)begin();});
center.addEventListener('click',()=>{if(latest)base=latest;});
window.addEventListener('pagehide',()=>stop());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)stop();});
update();
