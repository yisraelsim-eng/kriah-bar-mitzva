# "תלמיד" מלאכותי: קול אמיתי שעבר שינוי גובה/פורמנטים/קצב, עם שגיאות מכוונות וידועות
import json,numpy as np,pyworld as pw,soundfile as sf,sys
from collections import defaultdict
A=json.load(open('al.json'));R=json.load(open('rd.json'));TR=json.load(open('tr.json'))
name,seed,shift,warp,out=sys.argv[1],int(sys.argv[2]),float(sys.argv[3]),float(sys.argv[4]),sys.argv[5]
import os
KINDS=os.environ.get('KINDS','vowel,cons,stress,trope').split(',');GAP=int(os.environ.get('GAP','3'));RATE=float(os.environ.get('RATE','.75'))
NU=int(sys.argv[6]) if len(sys.argv)>6 else 10**6
rng=np.random.default_rng(seed)
FP=10.;H2=2  # 2 מסגרות WORLD לכל מסגרת מודל
an={}
def ana(n):
    if n not in an:
        x,_=sf.read(f'wav/{n}.wav',stop=int(16000*(A[n]['marks'][min(NU,len(A[n]['units']))]+.5)));x=x.astype(float);
        f0,t=pw.harvest(x,16000,f0_floor=60,f0_ceil=420,frame_period=FP);an[n]=(f0,pw.cheaptrick(x,f0,t,16000).astype('f4'),pw.d4c(x,f0,t,16000).astype('f4'))
    return an[n]
f0,sp,ap=ana(name);a=A[name];rd=R[name];tr=TR[name][:NU]
a={**a,'units':a['units'][:NU],'al':a['al'][:NU],'syl':a['syl'][:NU],'marks':a['marks'][:NU+1]};rd=rd[:NU]
def cv(i,k):
    s=a['syl'][i][k];o=a['al'][i][rd[i]['syl'][k]['on']]
    if not s or not o: return None
    p=int(o['t0'])*H2-5;q=int(s[1])*H2-4
    return (max(0,p),q) if q-p>=8 else None
bank=defaultdict(list)
for i,r in enumerate(rd):
    for k,s in enumerate(r['syl']):
        c=cv(i,k)
        if c: bank[(r['letters'][s['on']],s['v'])].append((c,int(k==r['stress']),i,r['ph'][s['on']]))
inv={id(q):kk[1] for kk,L in bank.items() for q in L}
bankv=lambda q:inv[id(q)]
def lin(x,n):
    x=np.asarray(x);j=np.linspace(0,len(x)-1,n);return x[np.round(j).astype(int)]
def f0i(seg):
    v=np.where(seg>0)[0]
    return np.interp(np.arange(len(seg)),v,seg[v]) if len(v)>2 else None
def putf0(dst,src): # גובה הצליל של src על הקוליות של dst
    s=f0i(src)
    if s is None: return dst
    return np.where(dst>0,np.interp(np.linspace(0,1,len(dst)),np.linspace(0,1,len(s)),s),0)
SAME=[set('אעה'),set('חכק'),set('טתד'),set('סשצז'),set('בופ'),set('מנ')]
F=[];Sx=[];Ap=[];log=[];marks=[0]
n=len(rd);bnd=[int(round(m*100)) for m in a['marks']]
pre=max(0,bnd[0]-20)
def emit(f,s,p):
    F.append(f);Sx.append(s);Ap.append(p)
tot=0
emit(f0[pre:bnd[0]],sp[pre:bnd[0]],ap[pre:bnd[0]]);tot=bnd[0]-pre;marks=[tot]
byT=defaultdict(list)
for i in range(n): byT[tr[i]].append(i)
last=-9
for i in range(n):
    x,y=bnd[i],bnd[i+1];f,s,p=f0[x:y].copy(),sp[x:y],ap[x:y];kind=None;info=None
    r=rd[i]
    if i-last>=GAP and rng.random()<RATE and 'יהוה' not in ''.join(c for c in a['units'][i]['p'] if 'א'<=c<='ת'):
        kind=rng.choice(KINDS)
        if kind in('vowel','cons','dag','ctl'):
            ks=[k for k in range(len(r['syl'])) if cv(i,k)]
            rng.shuffle(ks);kind2=kind;kind=None
            for k in ks:
                c=cv(i,k);l=r['letters'][r['syl'][k]['on']];v=r['syl'][k]['v']
                if kind2=='vowel':
                    if l=='ו': continue
                    cand=[(q,vv) for (ll,vv),L in bank.items() if ll==l and vv!=v for q in L if q[2]!=i]
                elif kind2=='dag': cand=[(q,q[3]) for L in bank.values() for q in L if q[3]!=r['ph'][r['syl'][k]['on']] and {q[3],r['ph'][r['syl'][k]['on']]} in({'b','v'},{'k','x'},{'p','f'},{'s','S'}) and bankv(q)==v and q[2]!=i]
                elif kind2=='ctl': cand=[(q,l) for q in bank.get((l,v),[]) if q[3]==r['ph'][r['syl'][k]['on']] and q[2]!=i and q[1]==(k==r['stress'])]
                else: cand=[(q,ll) for (ll,vv),L in bank.items() if vv==v and ll!=l and ll not in 'אהעוי' and l not in 'אהעוי' and not any(ll in g and l in g for g in SAME) for q in L if q[2]!=i]
                if not cand: continue
                # תורם באורך ובהטעמה דומים
                cand=[cand[j] for j in rng.permutation(len(cand))[:12]]
                q,w=min(cand,key=lambda z:abs(np.log((z[0][0][1]-z[0][0][0])/(c[1]-c[0])))+.3*(z[0][1]!=(k==r['stress'])))
                (da,db)=q[0];u0,u1=c[0]-x,c[1]-x
                if u0<0: u0=0
                m=max(db-da,int((u1-u0)*.9)) if u1-u0<2*(db-da) else 2*(db-da)
                nf=putf0(lin(f0[da:db],m),f[u0:u1]);e=np.sqrt(sp[c[0]:c[1]].sum(1).max()/sp[da:db].sum(1).max())**2
                f=np.r_[f[:u0],nf,f[u1:]];s=np.r_[s[:u0],lin(sp[da:db],m)*e,s[u1:]];p=np.r_[p[:u0],lin(ap[da:db],m),p[u1:]]
                kind=kind2;info=[k,w,a['units'][q[2]]['p']];break
        elif kind in('stress','sctl'):
            N=len(r['syl']);st=r['stress'];ok=False
            if N>=2 and st in (N-1,N-2):
                want=(1-(N-1-st)) if kind=='stress' else N-1-st;cand=[j for j in byT[tr[i]] if j!=i and len(rd[j]['syl'])>=2 and len(rd[j]['syl'])-1-rd[j]['stress']==want and cv(j,len(rd[j]['syl'])-1) and cv(j,len(rd[j]['syl'])-2)]
                c1,c2=cv(i,N-2),cv(i,N-1)
                if cand and c1 and c2 and c1[1]<=c2[0]+6:
                    j=int(rng.choice(cand));M=len(rd[j]['syl']);d1,d2=cv(j,M-2),cv(j,M-1);dd=[bnd[j],d1[0],d2[0],bnd[j+1]];cc=[x,c1[0],c2[0],y]
                    if all(b-a>5 for a,b in zip(dd,dd[1:])) and all(b-a>5 for a,b in zip(cc[1:],cc[2:])):
                        ff=[f0[cc[0]:cc[1]]];ss=[sp[cc[0]:cc[1]]];pp=[ap[cc[0]:cc[1]]]
                        for z in (1,2):
                            L=dd[z+1]-dd[z];ff.append(putf0(lin(f0[cc[z]:cc[z+1]],L),f0[dd[z]:dd[z+1]]))
                            S0=lin(sp[cc[z]:cc[z+1]],L);D0=sp[dd[z]:dd[z+1]];ss.append(S0*np.clip(np.percentile(D0.sum(1),90)/np.percentile(S0.sum(1),90),.1,10));pp.append(lin(ap[cc[z]:cc[z+1]],L))
                        f,s,p=map(np.concatenate,(ff,ss,pp));ok=True;info=[j,a['units'][j]['p']]
            if not ok: kind=None
        else:
            # החלפת הניגון כולו: עד ההברה המוטעמת וממנה, בנפרד
            st=r['stress'];fs=len(r['syl'])-1-st
            cand=[j for j in range(n) if j!=i and (tr[j]==tr[i])==(kind=='same') and rd[j]['stress']>=0 and len(rd[j]['syl'])-1-rd[j]['stress']==fs and abs(rd[j]['stress']-st)<=2 and cv(j,rd[j]['stress'])] if st>=0 and cv(i,st) else []
            if cand:
                ts=sorted({tr[j] for j in cand});t=rng.choice(ts);j=int(rng.choice([j for j in cand if tr[j]==t]))
                cc=[x,max(x,cv(i,st)[0]),y];dd=[bnd[j],max(bnd[j],cv(j,rd[j]['stress'])[0]),bnd[j+1]];ff=[];ss=[];pp=[]
                for z in (0,1):
                    a0,a1,b0,b1=cc[z],cc[z+1],dd[z],dd[z+1]
                    if a1-a0<4: continue
                    L=b1-b0 if z or b1-b0>=.6*(a1-a0) else a1-a0
                    S0=f0[a0:a1];D0=f0[b0:b1] if b1-b0>=6 else f0[dd[1]:dd[1]+8]
                    ff.append(putf0(lin(S0,L),D0));ss.append(lin(sp[a0:a1],L));pp.append(lin(ap[a0:a1],L))
                f,s,p=map(np.concatenate,(ff,ss,pp));info=[str(t),a['units'][j]['p']]
            else: kind=None
        if kind: last=i
    # קצב משתנה מעט ממילה למילה
    L=max(6,int(len(f)*rng.uniform(.85,1.12)));emit(lin(f,L),lin(s,L),lin(p,L));tot+=L;marks.append(tot);log.append([kind and str(kind),info])
f=np.concatenate(F).astype(float);s=np.concatenate(Sx).astype(float);p=np.concatenate(Ap).astype(float)
# גובה: הזזה + סטייה איטית; פורמנטים: מתיחת ציר התדר
dr=np.interp(np.arange(len(f)),np.arange(0,len(f)+200,100),rng.normal(0,.5,len(f)//100+3)[:len(np.arange(0,len(f)+200,100))])
f=np.where(f>0,f*2**((shift+dr)/12),0)
B=s.shape[1];src=np.arange(B)/warp
lo=np.floor(src).astype(int);hi=np.minimum(lo+1,B-1);w=src-lo;s=s[:,lo]*(1-w)+s[:,hi]*w;p=np.clip(p[:,lo]*(1-w)+p[:,hi]*w,1e-3,1-1e-6)
y=pw.synthesize(np.ascontiguousarray(f),np.ascontiguousarray(np.maximum(s,1e-16)),np.ascontiguousarray(p),16000,FP)
y=y/np.abs(y).max()*.6+rng.normal(0,.0012,len(y))
sf.write(f'wav/{out}.wav',y,16000);json.dump(dict(src=name,marks=[m/100 for m in marks],log=log),open(f'syn/{out}.json','w'),ensure_ascii=False)
from collections import Counter;print(out,len(y)/16000,Counter(l[0] for l in log))
