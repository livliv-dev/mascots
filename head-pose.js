const deg = x => x * 180/Math.PI;
const clamp=(x,l)=>Math.min(l,Math.max(-l,x));
const delta=(a,b)=>((a-b+540)%360)-180;
export function readPose(m){
 return { yaw:-deg(Math.atan2(-m[2],Math.hypot(m[6],m[10]))), pitch:-deg(Math.atan2(m[6],m[10])) };
}
export function drive(g,pose,base){
 if(!g||g.state!=='live'||!pose||!base)return false;
 if(![pose.yaw,pose.pitch,base.yaw,base.pitch].every(Number.isFinite))return false;
 g.show=9;g.idle=0;
 g.go=clamp(delta(pose.yaw,base.yaw)*1.22,43);
 g.up=clamp(delta(pose.pitch,base.pitch),11);
 return true;
}
