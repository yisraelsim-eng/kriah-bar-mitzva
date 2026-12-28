# שתילת שגיאות בזמן האימון: החלפת צירוף עיצור+תנועה בצירוף אחר מאותו קורא, בגובה ובאורך דומים, עם תווית מעודכנת
import numpy as np
from collections import defaultdict
PH=['']+list('bvgdhzxtyklmnspfcrS')+list('aeiou')+list('AEIOU')+['@']
V=set(range(20,30));SH=30;C=set(range(1,20));lo=lambda p:p-5 if 25<=p<=29 else p
PAIR=[{1,2},{10,7},{15,16},{19,14}]
def f0(x):
    # גובה גס לכל 20 מ"ש
    if len(x)>320*4000+1024: return np.concatenate([f0(x[a:a+320*4000+1024]) for a in range(0,len(x)-1344,320*4000)])
    n=1024;h=320;T=max(1,(len(x)-n)//h);F=np.lib.stride_tricks.sliding_window_view(x,n)[::h][:T].astype('f4');F=F-F.mean(1,keepdims=True);S=np.fft.rfft(F,2048);ac=np.fft.irfft(np.abs(S)**2)[:,:n];ac/=ac[:,:1]+1e-9;a=ac[:,40:230];k=a.argmax(1);return np.where(a.max(1)>.45,16000/(k+40),0.)
class Pool:
    def __init__(s,A,wav,key): s.A=A;s.wav=wav;s.key=key;s.P=defaultdict(lambda:defaultdict(list));s.F={};s.done=set()
    def add(s,n):
        if n in s.done: return
        s.done.add(n);a=s.A[n];x=s.wav(n).astype('f4')/32767;s.F[n]=F=f0(x);W=a['pt'];pr=[(p,t,i,j) for i,(ps,ts) in enumerate(zip(a['ph'],W)) for j,(p,t) in enumerate(zip(ps,ts))]
        for z in range(len(pr)-2):
            (c,t,i,j),(v,t1,i1,_),(c2,t2,_,_)=pr[z],pr[z+1],pr[z+2]
            if c in C and (v in V or v==SH) and i1==i and c2 in C and a['lp'][i]>-.4 and .08<t2-t<1.6:
                g=F[int(t*50):int(t2*50)];g=g[g>0];s.P[s.key(n)][(c,v)].append((n,t-.05,t2-.05,float(np.median(g)) if len(g)>2 else 0.,i))
    def donor(s,n,want,dur,f,i,rng,stressed=None):
        D=s.P[s.key(n)];K=[k for k in D if want(*k)]
        if not K: return None
        k=K[rng.integers(len(K))];L=D[k];ix=rng.permutation(len(L))[:60];cost=lambda q:abs(np.log((q[2]-q[1])/dur))*(1. if stressed is None else .1)+(abs(12*np.log2(q[3]/f))/3 if q[3] and f else 1.)
        L=[L[z] for z in ix if not(L[z][0]==n and L[z][4]==i)]
        if not L: return None
        q=min(L,key=cost)
        if cost(q)>1.3: return None
        x=s.wav(q[0])[int(q[1]*16000):int(q[2]*16000)].astype('f4')/32767
        if q[3] and f:
            r=float(np.clip(f/q[3],.84,1.19));x=np.interp(np.arange(0,len(x)-1,r),np.arange(len(x)),x).astype('f4')
        return k,x
def edit(pool,n,i0,i1,rng,rate=.16,stress=0.):
    """קטע של מילים i0..i1 עם שגיאות. מחזיר אות, תוויות"""
    A=pool.A[n];x=pool.wav(n);F=pool.F[n];a0=max(0,A['m'][i0]-.03);a1=A['m'][i1]+.03
    pr=[[p,t,i] for i in range(i0,i1) for p,t in zip(A['ph'][i],A['pt'][i])];lab=[p for p,_,_ in pr];cuts=[];z=0
    # הזזת הטעמה שלמה במילה: ההברה המוטעמת נחלשת ושכנתה מתחזקת
    mv={}
    if stress:
        by={}
        for q in range(len(pr)-2):
            (c,t,i),(v,t1,ii),(c2,t2,_)=pr[q],pr[q+1],pr[q+2]
            if ii==i and v in V: by.setdefault(i,[]).append(q if c in C and c2 in C and .08<t2-t<1.6 and A['lp'][i]>-.8 else None)
        for i,L in by.items():
            if len(L)<2 or rng.random()>stress: continue
            S=[k for k,q in enumerate(L) if q is not None and pr[q+1][0]>=25]
            if not S: continue
            k=S[0];N=[n for n in (k-1,k+1) if 0<=n<len(L) and L[n] is not None and pr[L[n]+1][0]<25]
            if not N: continue
            r={}
            for q in (L[k],L[N[rng.integers(len(N))]]):
                (c,t,_),(v,_,_),(_,t2,_)=pr[q],pr[q+1],pr[q+2];g=F[int(t*50):int(t2*50)];g=g[g>0];w=v+5 if v<25 else v-5
                d=pool.donor(n,lambda a,b:a==c and b==w,t2-t,float(np.median(g)) if len(g)>2 else 0.,i,rng,True)
                if not d: break
                r[q]=d
            if len(r)==2: mv.update(r)
    while z<len(pr)-2:
        (c,t,i),(v,t1,ii),(c2,t2,_)=pr[z],pr[z+1],pr[z+2]
        if z in mv:
            (a,b),y=mv[z];s0=x[int(max(0,t-.05)*16000):int((t2-.05)*16000)].astype('f4')/32767;e=np.sqrt((s0**2).mean()/((y**2).mean()+1e-9));cuts.append((t-.05,t2-.05,y*float(np.clip(e,.4,2.5))));lab[z]=a;lab[z+1]=b;z+=2;continue
        if c in C and (v in V or v==SH) and ii==i and c2 in C and .08<t2-t<1.6 and A['lp'][i]>-.8 and rng.random()<rate:
            g=F[int(t*50):int(t2*50)];g=g[g>0];f=float(np.median(g)) if len(g)>2 else 0.;d=t2-t;u=rng.random();N=None;st=None
            if u<.2: N=lambda a,b:b in V and a==c and lo(b)!=lo(v) and (v==SH or (b>=25)==(v>=25))          # תנועה
            elif u<.38: N=lambda a,b:b==v and a!=c                                                             # עיצור
            elif u<.53:                                                                                      # דגש/רפה, שׁ/שׂ
                q=[p for p in PAIR if c in p]
                if q: o=(q[0]-{c}).pop();N=lambda a,b:a==o and lo(b)==lo(v)
            elif u<.9 and v in V: st=True;w=v+5 if v<25 else v-5;N=lambda a,b:a==c and b==w                  # הטעמה
            elif u<.95: cuts.append((t-.05,t2-.05,np.zeros(0,'f4')));lab[z]=lab[z+1]=0;z+=2;continue          # השמטה
            else: N=lambda a,b:a==c and b==v                                                                 # אותו דבר, קול אחר: ביקורת
            q=N and pool.donor(n,N,d,f,i,rng,st)
            if q:
                (a,b),y=q;s0=x[int(max(0,t-.05)*16000):int((t2-.05)*16000)].astype('f4')/32767;e=np.sqrt((s0**2).mean()/((y**2).mean()+1e-9));y=y*float(np.clip(e,.4,2.5));cuts.append((t-.05,t2-.05,y));lab[z]=a;lab[z+1]=b;z+=2;continue
        z+=1
    out=np.zeros(0,'f4');p=a0
    def join(o,y,k=128):
        if len(o)<k or len(y)<k: return np.r_[o,y]
        r=np.linspace(0,1,k,dtype='f4');return np.r_[o[:-k],o[-k:]*(1-r)+y[:k]*r,y[k:]]
    for s,e,y in cuts:
        s=max(s,p);out=join(out,x[int(p*16000):int(s*16000)].astype('f4')/32767);out=join(out,y);p=e
    out=join(out,x[int(p*16000):int(a1*16000)].astype('f4')/32767);return out,[q for q in lab if q],len(cuts)
