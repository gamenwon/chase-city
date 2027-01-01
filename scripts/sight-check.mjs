// How far ahead the driver sees, in seconds at the speed driven: real steps
// of the rules on straight roads, phone screen, each way, at 100 % and 120 %.
//   npx vite --port 5175 --host 127.0.0.1     (in another terminal)
//   PW_CHROMIUM_PATH=<a chromium> node scripts/sight-check.mjs [port]
// avg / min: seconds until the edge of the screen; px: where the car stands.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), { chromium } = require("playwright");
(async()=>{const b=await chromium.launch({executablePath:process.env.PW_CHROMIUM_PATH||undefined,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:.25});p.on("pageerror",e=>console.log("PE",e.message.slice(0,200)));await p.addInitScript(()=>{window.requestAnimationFrame=()=>0});await p.goto(`http://127.0.0.1:${process.argv[2] || 5175}/street.html?preset=old`);await p.waitForFunction(()=>window.__STREET__,null,{timeout:40000,polling:200});await p.waitForTimeout(1500);
for(const car of ["starter","super"])for(const z of [1,1.2]){const r=await p.evaluate(async([z,car])=>{const T=__STREET__,V=T.view.camera.position.constructor;await T.apply({preset:"old",zoom:z});const out={};
for(const [k,dx,dz,x,z0] of [["N",0,-1,57.5,75],["S",0,1,57.5,-75],["W",-1,0,75,19.5],["E",1,0,-75,19.5]]){T.restart();T.sim.reset(T.sim.missionId,car);T.sim.start();const P=T.sim.player;Object.assign(P,{x,z:z0,angle:Math.atan2(-dx,-dz),vx:0,vz:0});T.view.cameraRig.reset();T.view.cameraRig.update(P,5);
let min=1e9,vm=0,n=0,sum=0,px;for(let i=0;i<300;i++){T.sim.police.forEach(c=>{c.x=500;c.z=500});T.step({left:false,right:false});T.view.cameraRig.update(P,1/60);T.view.syncCamera();
const v=Math.hypot(P.vx,P.vz);if(i<120||v<15)continue;vm=Math.max(vm,v);const c=T.view.camera;c.updateMatrixWorld();let d=0;while(d<200){const q=new V(P.x+dx*d,0,P.z+dz*d).project(c);if(Math.abs(q.x)>1||q.y>1-2*60/844||q.y<-1+40/844)break;d+=.5}min=Math.min(min,d/v);sum+=d/v;n++;const q=new V(P.x,0,P.z).project(c);px=[Math.round((q.x+1)*195),Math.round((1-q.y)*422)]}
out[k]={avg:+(sum/n).toFixed(2),min:+min.toFixed(2),v:+vm.toFixed(1),n,px}}return out},[z,car]);console.log(car,z,JSON.stringify(r))}
await b.close()})().catch(e=>console.log(e.message.slice(0,600)))
