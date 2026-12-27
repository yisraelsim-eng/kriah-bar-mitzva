// שורות אימון לטעמים. tv.mjs al.json out
import fs from 'fs';import {tropeVec} from '../../js/trope.js';import {trope} from '../../js/hebrew.js';import {readingOf} from '../../js/ctc.js';import {phones} from '../../js/phones.js';
if(process.argv[1].endsWith("tv.mjs")){}
const [al,out]=process.argv.slice(2),J=f=>JSON.parse(fs.readFileSync(f)),A=J(al),X=J('../v2/text.json'),PA=J('../pt/al.json'),m=[],v=[];
export const strOf=(ph,pt,end)=>{const z=ph.findIndex(o=>o.k!=null&&o.p>='A'&&o.p<='Z');if(z<0)return null;let a=z;while(a>0&&ph[a-1].k==null&&ph[a-1].p!=='@'&&ph[a-1].f==null&&z-a<2)a--;const s=a<z?pt[z-1]:pt[z];let q=z+1;return{s0:s,s1:q<ph.length?pt[q]:end,f:ph.slice(z+1).filter(o=>o.k!=null).length,ns:ph.filter(o=>o.k!=null).length}};
for(const n in A){const a=A[n];if(!a.pt||!fs.existsSync(`ft/${n}.f32`))continue;const U=(X[n]||PA[n]).units,b=fs.readFileSync(`ft/${n}.f32`),F=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),T=F.length/2,p=F.subarray(0,T),db=F.subarray(T),haf=/-H$|^xh|_3$|_1$/.test(n)&&/^(Reeh|xh|pt)|my_[2-7]_3|my_6_1/.test(n);
 U.forEach((u,i)=>{if(a.lp[i]<-1)return;const ph=phones(u);if(ph.length!==a.pt[i].length)return;const s=strOf(ph,a.pt[i],a.m[i+1]);if(!s)return;const x=tropeVec(p,db,a.m[i]*50,a.m[i+1]*50,s.s0*50-2,s.s1*50-2,s.f,s.ns,haf);if(!x)return;m.push([n,i,trope(u).name,+haf]);v.push(...x)})}
fs.writeFileSync(out+'.f32',Buffer.from(Float32Array.from(v).buffer));fs.writeFileSync(out+'.json',JSON.stringify(m));const c={};m.forEach(r=>c[r[2]]=(c[r[2]]||0)+1);console.log(m.length,v.length/m.length,c);
