import fs from 'node:fs'; import * as D from '../../js/dsp.js';
const S=process.argv[2]; const V=JSON.parse(fs.readFileSync(S+'/in.json')),M=JSON.parse(fs.readFileSync(S+'/meta.json'));
const rd=n=>{const b=fs.readFileSync(`${S}/out/${n}.f32`);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));};
const F={};let t0=Date.now(),sec=0;for(const k in M){const x=rd(k);sec+=x.length/16000;F[k]=D.features(x);}
console.log('features',sec.toFixed(0)+'s audio',Date.now()-t0,'ms');
const be=[];
for(const strict of ['easy','normal','hard']) for(const mode of ['true','guess']){
 const c={okRed:0,ok:0,okNull:0,mel:0,melRed:0,skip:0,skipRed:0,nearRed:0,melNull:0};
 V.forEach((v,i)=>{const T=F[i+'T'];const g=D.guessMarks(T,v.w.map(w=>w[2]));if(mode=='guess'&&strict=='easy')g.slice(1,-1).forEach((t,k)=>be.push(Math.abs(t-M[i+'T'].marks[k+1])));
  for(const k of 'GE'){const r=D.compareMelody(T,F[i+k],mode=='true'?M[i+'T'].marks:g,strict).words;
   M[i+k].lab.forEach((l,j)=>{c[l]++;const o=r[j].ok;if(o===null&&l!='skip')c[l+'Null']++;if(o===false)c[l+'Red']++;
    if(l=='mel'&&o!==false&&(r[j-1]?.ok===false||r[j+1]?.ok===false))c.nearRed++;});}});
 console.log(strict,mode,JSON.stringify(c),`false-red ${(100*c.okRed/c.ok).toFixed(1)}%  caught ${(100*c.melRed/c.mel).toFixed(0)}%  skips ${(100*c.skipRed/c.skip).toFixed(0)}%`);}
be.sort((a,b)=>a-b);console.log('guess boundary err s: median',be[be.length>>1].toFixed(2),'p80',be[be.length*.8|0].toFixed(2));
