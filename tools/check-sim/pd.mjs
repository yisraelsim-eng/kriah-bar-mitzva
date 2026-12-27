// דגימות אימון לתנועות והטעמה, דרך קוד האתר. קלט: h/N.hf32 (זמני)
import fs from 'fs';import * as C from '../../js/ctc.js';import * as K from '../../js/check.js';
const n=process.argv[2],A=JSON.parse(fs.readFileSync(n.startsWith('sy_')?'al_sy.json':'al.json'))[n],sy=n.startsWith('sy_')?JSON.parse(fs.readFileSync(`syn/${n}.json`)):null;
const b=fs.readFileSync(`h/${n}.hf32`),h=new Float32Array(b.buffer,b.byteOffset,b.length/4),T=h.length/1024;const f=JSON.parse(fs.readFileSync(`h/${n}.ft.json`)),ft={db:Float32Array.from(f.db),pitch:Float32Array.from(f.pitch)};
const vm=[],vv=[],sm=[],sv=[];
A.units.forEach((u,i)=>{const lp=A.al[i].filter(Boolean),bad=lp.length?lp.reduce((s,o)=>s+o.lp,0)/A.al[i].length<-2:true;const [k,inf]=sy?sy.log[i]:[null];if(bad&&!sy)return;const r=C.readingOf(u),syl=C.sylTimes(u,A.al[i],Math.round(A.marks[i+1]*50)).map(t=>t&&[t[0],Math.min(T,t[1])]);
 syl.forEach((t,q)=>{if(!t||t[1]<=t[0])return;const v=new Float32Array(1024);for(let x=t[0];x<t[1];x++)for(let j=0;j<1024;j++)v[j]+=h[x*1024+j]/(t[1]-t[0]);const hit=k==='vowel'&&inf[0]===q;vm.push([i,q,r.syl[q].v,hit?inf[1]:r.syl[q].v,k]);vv.push(v)});
 if(syl.every(t=>t&&t[1]>t[0])){const F=K.stressFeat(u,syl,h,ft);if(F){sm.push([i,F.last?1:0,(k==='stress')?(F.last?0:1):(F.last?1:0),k]);const o=new Float32Array(1042);o.set(F.h);o.set(F.x,1024);sv.push(o)}}});
fs.mkdirSync('pd',{recursive:true});fs.writeFileSync(`pd/${n}.json`,JSON.stringify({vm,sm}));fs.writeFileSync(`pd/${n}.v`,Buffer.concat(vv.map(v=>Buffer.from(v.buffer))));fs.writeFileSync(`pd/${n}.s`,Buffer.concat(sv.map(v=>Buffer.from(v.buffer))));
