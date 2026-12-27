// מדידה מסכמת: קוד האתר, קטעים קצרים עם הקשר של אותו קול, 4 "תלמידים" מלאכותיים + קורא אמיתי
import fs from 'fs';import * as K from '../../js/check.js';import * as C from '../../js/ctc.js';import {features,compareMelody} from '../../js/dsp.js';import {trope} from '../../js/hebrew.js';import {execFileSync} from 'child_process';
const R='../../data/',D=JSON.parse(fs.readFileSync(R+'reeh.json')),VO=JSON.parse(fs.readFileSync(R+'reeh.voice.json'));let P;
const A=JSON.parse(fs.readFileSync('al_sy.json')),AL=JSON.parse(fs.readFileSync('al.json'));
const rd=f=>{const b=fs.readFileSync(f);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))},W={};const wav=f=>W[f]||=(()=>{const b=execFileSync('ffmpeg',['-v','error','-i',f,'-f','f32le','-ac','1','-'],{maxBuffer:1e9});return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))})();
const secOf=v=>D.sections.find(s=>v>=s.v[0]&&v<=s.v[1]).id;
const st={};const add=(k,o)=>(st[k]||=[]).push(o);
for(const n of process.argv.slice(2)){const s=JSON.parse(fs.readFileSync(`syn/${n}.json`));P=K.readProbe(JSON.parse(fs.readFileSync(`probe_${s.src}.json`)));const T=AL[s.src],id=s.src.slice(5),haf=id==='H';
 const bank=[];D.verses.forEach((v,i)=>{const q=secOf(i);if(q===id||(q==='H')!==haf)return;VO.verses[v.ref].desc.forEach((d,k)=>d.x&&bank.push({t:trope(v.units[k]).name,x:d.x,f:d.f}))});if(haf)bank.push(...VO.extra);
 for(const [i,z] of JSON.parse(fs.readFileSync(`ctx/far_${n}.json`))){const f=`ctx/far_${n}_${i}`,e=rd(f+'.f32'),h=rd(f+'.h'),x=rd(f+'.x').map(v=>v*.1),ft=features(x),TT=Math.min(e.length/29,ft.frames),u=A[n].units.slice(i,z),al=C.forceAlign(e,TT,u);if(!al)continue;const m=C.wordMarks(al,ft.db,TT);
  const t0=T.marks[i],tf=features(wav(`wav/${s.src}.wav`).subarray(t0*16000|0,T.marks[z]*16000|0)),cm=compareMelody(tf,ft,T.marks.slice(i,z+1).map(q=>q-t0)),own=K.describe(u,al,m,ft);
  u.forEach((w,q)=>{const [v,k]=A[n].ids[i+q],d=VO.verses[D.verses[v].ref].desc[k],c=K.checkUnit(w,al[q],[m[q],m[q+1]],e,h,ft,P,d,bank),p=K.pronounce(c,d,w),mw=cm.words[q],tr=K.tropeScore(own[q].x,trope(w).name,bank),sc=K.tuneScore(mw.err,tr);
   add(n==='sy_r2'?'real':s.log[i+q][0]||'ok',{letter:p.ok===false&&p.why==='letter',vowel:p.ok===false&&p.why==='vowel',sus:!!c.stress&&c.stress.s>K.LIM.stress,sN:!!c.stress,mel:sc===null?null:sc>K.LIM.tune.normal||!!mw.flat})})}}
for(const k in st){const L=st[k],f=g=>(L.filter(g).length/L.length*100).toFixed(1)+'%';console.log(k.padEnd(7),'n',L.length,'letter',f(x=>x.letter),'vowel',f(x=>x.vowel),'melody',f(x=>x.mel),'red',f(x=>x.letter||x.vowel||x.mel),'stress-hint',f(x=>x.sus&&!(x.letter||x.vowel||x.mel)),'any',f(x=>x.letter||x.vowel||x.mel||x.sus))}
