// יישור צלילים מהמודל המאומן. al1.mjs dir tempo out [merge]
import fs from 'fs';import {align} from '../../js/gop.js';import {phones,PH} from '../../js/phones.js';
const [dir,t,out]=process.argv.slice(2),J=f=>JSON.parse(fs.readFileSync(f)),X=J('../v2/text.json'),PA=J('../pt/al.json'),O=fs.existsSync(out)?J(out):{},K=PH.length;
function h2f(b){const o=new Float32Array(b.length/2);for(let i=0;i<o.length;i++){const h=b.readUInt16LE(i*2),s=h&0x8000?-1:1,e=(h>>10)&31,f=h&1023;o[i]=e===0?s*f*2**-24:e===31?-1e4:s*2**(e-15)*(1+f/1024)}return o}
let good=0,all=0;
for(const f of fs.readdirSync(dir)){const n=f.slice(0,-4),U=X[n]?.units||PA[n]?.units;if(!U?.length)continue;const raw=fs.readFileSync(dir+'/'+f),e=h2f(raw.subarray(10+raw.readUInt16LE(8))),T=e.length/K,P=U.map(u=>phones(u).map(x=>PH.indexOf(x.p))),q=P.flat();const a=align(e,T,q);if(!a){console.log('fail',n);continue}
 let z=0;const w=P.map(p=>p.map(()=>a[z++])),m=[Math.max(0,w[0][0].t0-6)];for(let i=1;i<w.length;i++){const x=w[i-1].at(-1).t1,y=w[i][0].t0;m.push(Math.max(m[i-1],y-x<8?y-2.5:y-4))}m.push(Math.min(T,w.at(-1).at(-1).t1+25));
 const lp=w.map(p=>p.reduce((s,o)=>s+Math.max(-9,o.s),0)/p.length);
 if(O[n]){const md=a=>[...a].sort((x,y)=>x-y)[a.length>>1];if(md(O[n].lp)>md(lp)+.02&&O[n].pt)continue}
 O[n]={m:m.map(v=>+(v/50*t).toFixed(3)),lp:lp.map(v=>+v.toFixed(2)),ph:P,pt:w.map(p=>p.map(o=>+(o.t0/50*t).toFixed(3))),src:X[n]?'v2/wav':'v2/w0'};const b=lp.filter(v=>v<-1).length;good+=lp.length-b;all+=lp.length;
 console.log(n.padEnd(18),U.length,'med',[...lp].sort((x,y)=>x-y)[lp.length>>1].toFixed(2),'bad',(b/lp.length).toFixed(2))}
console.log('good words',good,'of',all);fs.writeFileSync(out,JSON.stringify(O));
