// מדידה מסכמת על הקורא השני: האתר הישן מול החדש, אותם קטעים. fin3.mjs egdir trope.json names...
import fs from 'fs';import {execFileSync} from 'child_process';
import * as K from '../../js/check.js';import {features,compareMelody} from '../../js/dsp.js';import {PH} from '../../js/phones.js';import {trope} from '../../js/hebrew.js';
const [dir,nf,...N]=process.argv.slice(2),J=f=>JSON.parse(fs.readFileSync(f)),f32=b=>new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),W={},wav=f=>W[f]||=f32(execFileSync('ffmpeg',['-v','error','-i',f,'-f','f32le','-ac','1','-ar','16000','-'],{maxBuffer:1e9}));
const A=J('../v2/s2/al.json'),net=K.tropeNet(J(nf)),AL=J(process.env.AL||'al3.json'),X=J('../v2/text.json'),PA=J('../pt/al.json'),L=PH.length,TE={};
// מורה: קורא אחר באותם פסוקים
for(const n in AL){if(n.startsWith('my')||n[0]==='l')continue;(X[n]||PA[n]).ids.forEach((q,i)=>{if(typeof q[0]==='string')TE[q.join('/')]={n,i}})}
const R=[];
for(const n of N){const s=A[n]?null:J(`../v2/s2/syn/${n}.json`),src=s?s.src:n,x=wav(`../v2/s2/wav/${n}.wav`),mk=A[n]?.marks||s.marks;for(const [a,z,t0] of J(`${dir}/${n}.json`)){const e=f32(fs.readFileSync(`${dir}/${n}_${a}.f32`)),U=A[src].units.slice(a,z),ids=A[src].ids.slice(a,z),y=x.slice(t0*16000|0,Math.min(x.length/16000,mk[z]+.15)*16000|0),ft=features(y),haf=/^(Isaiah|Jer|Joel|II? Sam)/.test(ids[0][0]),h=K.hear(U,{e,T:e.length/L},ft,net,haf);
 const tr=ids.map(q=>TE[q.join('/')]);let cm=null,td=null;if(tr.every(Boolean)&&tr.every((t,i)=>t.n===tr[0].n&&t.i===tr[0].i+i)){const {n:tn,i:ti}=tr[0],m=AL[tn].m.slice(ti,ti+z-a+1),q=m[0];cm=compareMelody(features(wav(`../${AL[tn].src}/${tn}.wav`).slice(q*16000|0,m.at(-1)*16000|0)),ft,m.map(v=>v-q));}
 U.forEach((u,i)=>{const w=h?.words[i];R.push({n,i:a+i,p:u.p,t:trope(u).name,k:s?.log[a+i][0]??null,inf:s?.log[a+i][1]??null,lp:w?.lp??-99,c:w?.c,v:w?.v,st:w?.st,tr:w?.tr,err:cm?.words[i].err??null,flat:cm?.words[i].flat??null,skip:cm?.words[i].skipped??null})})}}
fs.writeFileSync(`${dir}/fin.json`,JSON.stringify(R));
const g=R.filter(r=>(r.k===null||r.k==='same')),pc=(a,f)=>(a.filter(f).length/a.length*100).toFixed(1)+'%',pr=r=>K.pronounce(r,null,{p:r.p}),tu=r=>{const s=K.tuneScore(r.err,r.tr,null);return s!==null&&s>K.LIM.tune.normal};
console.log('clean',g.length,'pron',pc(g,r=>pr(r).ok===false),'sus',pc(g,r=>pr(r).sus),'tune',pc(g,tu),'with teacher tune',pc(g.filter(r=>r.err!==null),tu),g.filter(r=>r.err!==null).length,'any red',pc(g,r=>pr(r).ok===false||tu(r)));
for(const k of ['cons','vowel','dag','stress','trope']){const q=R.filter(r=>r.k===k);console.log(k,q.length,'pron',pc(q,r=>pr(r).ok===false),'stress',pc(q,r=>pr(r).why==='stress'||pr(r).sus),'tune',pc(q,tu),'any red',pc(q,r=>pr(r).ok===false||tu(r)))}
