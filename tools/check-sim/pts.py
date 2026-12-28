# נקודות חשד: pen_j(x) יורדת בקטעים, סכום, שני ספים. LORO. pts.py dirs... [--out f]
import sys,json,numpy as np
from scipy.optimize import minimize
a=[x for x in sys.argv[1:] if not x.startswith('--')];sys.argv=['x']+a
exec(open('wl.py').read().split("F={")[0])
KN=[-12,-6,-3,-1,1,3,6]
X3=A[:,[0,2,4]]
def seg(X): return np.concatenate([np.stack([hi-np.clip(X[:,j],lo,hi) for lo,hi in zip(KN,KN[1:])],1) for j in range(3)],1)
D=seg(X3)
def weights(tr):
    w=np.zeros(len(R))
    for r in set(g[tr]):
        for K in KS: m=tr&(g==r)&(k==K);w[m]=1/max(1,m.sum())/4
        m=tr&(g==r)&(k=='None');w[m]=1.6/m.sum();m=tr&(g==r)&np.isin(k,['ctl','sctl']);w[m]=(.4/m.sum() if m.sum() else 0)
    return w/w.sum()
def fit(tr,reg=2e-3):
    w=weights(tr)[tr];y=np.where(cl,-1.,1.)[tr];Z=D[tr]
    def f(p):
        z=Z@p[1:]+p[0];s=1/(1+np.exp(y*z));return (w*np.logaddexp(0,-y*z)).sum()+reg*(p[1:]**2).sum(),np.r_[-(w*y*s).sum(),-(Z*(w*y*s)[:,None]).sum(0)+2*reg*p[1:]]
    return minimize(f,np.r_[-1,np.full(D.shape[1],.1)],jac=True,bounds=[(None,None)]+[(0,None)]*D.shape[1],method='L-BFGS-B').x
def line(z,T,t): return ' '.join(f'{np.mean(z[T&(k==K)]>t)*100:4.0f}' for K in ('None',)+KS)
exec('def score'+open('wl.py').read().split('def score')[1].split('if __name__')[0])
AR=[r for f in a for r in json.load(open(f+'/rows.json')) if r['k']!='trope']
from collections import Counter as CC
NT=CC((rd(r['n']),str(r['k'])) for r in AR)
def full(z,te,t): return [100*np.sum(z[(g==te)&(k==K)]>t)/NT[(te,K)] for K in('None',)+KS]
if __name__=='__main__':
    G=[r for r in('my','wi','ar') if (g==r).any()]
    for reg in (2e-3,):
        HO=[];Q={.08:[],.15:[]};RQ=[]
        for te in G:
            T=g==te;p=fit(~T,reg);z=D@p[1:];RQ.append(score(z,T))
            for q in Q:
                # סף: שיעור סימוני שווא ממוצע q על קוראי האימון
                ts=np.linspace(0,12,600);fp=np.mean([[np.mean(z[(g==r)&(k=='None')]>t) for t in ts] for r in G if r!=te],0);t=ts[np.argmax(fp<=q)];Q[q].append([np.mean(z[T&(k==K)]>t) for K in('None',)+KS]);HO.append((te,q,full(z,te,t)));print(te,q,f'{t:.2f}',np.round(full(z,te,t)))
        RQ=np.array(RQ);print('reg',reg,'equal-fp5',(RQ.mean(0)[0]*100).round(),RQ[:,0].mean().round(3),'fp12',(RQ.mean(0)[1]*100).round(),RQ[:,1].mean().round(3))
        for q in Q: print(' abs',q,(np.mean(Q[q],0)*100).round(1))
    p=fit(np.ones(len(R),bool));z=D@p[1:];print('ALL pts per knot',{n:[round(float(v),3) for v in p[1+6*j:7+6*j]] for j,n in enumerate('c v st'.split())})
    ts=np.linspace(0,12,1200);fp=np.mean([[np.mean(z[(g==r)&(k=='None')]>t) for t in ts] for r in G],0)
    for q in (.03,.05,.06,.08,.12,.15): t=ts[np.argmax(fp<=q)];print(q,f'{t:.2f}',' | '.join(r+line(z,g==r,t) for r in G))

    print('mean held-out',{q:np.mean([h[2] for h in HO if h[1]==q],0).round(1).tolist() for q in Q})
