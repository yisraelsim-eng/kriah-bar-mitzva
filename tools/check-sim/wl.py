import json,sys,numpy as np,warnings;warnings.filterwarnings('ignore')
from sklearn.linear_model import LogisticRegression as LR
R=[r for f in sys.argv[1:] for r in json.load(open(f+'/rows.json')) if r['lp']>-90 and r['k']!='trope' and (r['lp']>=-3 or 2*sum(o['e']>-3 for o in r['ph'])>=len(r['ph']))]
def rd(n):
    n=n[3:] if n[0] in 'nc' and n[2]=='_' else n;return n[:2]
g=np.array([rd(r['n']) for r in R]);k=np.array([str(r['k']) for r in R]);cl=np.isin(k,['None','same','ctl','sctl']);KS=('cons','vowel','dag','stress')
def srt(a,n,f=9): a=sorted(a)[:n];return a+[f]*(n-len(a))
def feats(r):
    c=[min(o['s'],o.get('del') if o.get('del') is not None else 99) for o in r['ph'] if o['kind']=='c'];v=[min(o['s'],o.get('del') if o.get('del') is not None else 99) for o in r['ph'] if o['kind']=='v']
    st=(r.get('st') or {}).get('s',9);vs=[o for o in r['ph'] if o.get('k') is not None];S=[o['up'] for o in vs if 'A'<=o['p']<='Z'];O=[o['up'] for o in vs if not 'A'<=o['p']<='Z' and o.get('up') is not None]
    a=np.clip(srt(c,2)+srt(v,2)+[st],-12,8);u=np.clip([S[0] if S else 8,-(max(O) if O else -8)],-10,8)
    e=[o['e'] for o in r['ph']]
    return a,u,[sum(max(-8,min(0,x)) for x in c),sum(max(-8,min(0,x)) for x in v),sum(max(-3,x) for x in e),min(e),r['lp'],len(e),len(e)>0 and np.log(max(1,(r['ph'][-1]['t0']-r['ph'][0]['t0'])/len(e)))]
f=[feats(r) for r in R];A=np.array([x[0] for x in f]);U=np.array([x[1] for x in f]);M=np.array([x[2] for x in f],float)
h=lambda X,ts:np.concatenate([np.minimum(X,t) for t in ts],1)
F={'3 lin':A[:,[0,2,4]],'3 hinge':h(A[:,[0,2,4]],(8,3,0,-4)),'3 h2':h(A[:,[0,2,4]],(3,-3)),'+2nd':np.c_[h(A[:,[0,2,4]],(8,3,0,-4)),h(A[:,[1,3]],(3,0))],'+up':np.c_[h(A[:,[0,2,4]],(8,3,0,-4)),h(U,(8,2,-2))],'+sum':np.c_[h(A[:,[0,2,4]],(8,3,0,-4)),M[:,:2]],'+e':np.c_[h(A[:,[0,2,4]],(8,3,0,-4)),M[:,2:]],'all':np.c_[h(A,(8,3,0,-4)),h(U,(8,2,-2)),M]}
def fit(X,tr,C=.3):
    y=~cl;w=np.zeros(len(R))
    for r in set(g[tr]):
        for K in KS: m=tr&(g==r)&(k==K);w[m]=1/max(1,m.sum())/4
        m=tr&(g==r)&(k=='None');w[m]=1.2/m.sum();m=tr&(g==r)&np.isin(k,['ctl','sctl']);w[m]=(.8/m.sum() if m.sum() else 0)
    mu,sd=X[tr].mean(0),X[tr].std(0)+1e-6;l=LR(C=C,max_iter=5000).fit((X-mu)[tr]/sd,y[tr],sample_weight=w[tr]*1000);return (X@(l.coef_[0]/sd)+l.intercept_[0]-mu@(l.coef_[0]/sd)),l.coef_[0]/sd,l.intercept_[0]-mu@(l.coef_[0]/sd)
def score(z,te):
    t=[np.quantile(z[te&(k=='None')],1-q) for q in(.05,.12)];return np.array([[np.mean(z[te&(k==K)]>u) for K in KS] for u in t])
if __name__=='__main__':
    Z={'rule':np.maximum.reduce([-A[:,0]-4,-A[:,2]-4,-A[:,4]])}
    for nm in ['rule']+list(F):
        o=[];sm=[]
        for te in('my','wi','ar'):
            z=Z['rule'] if nm=='rule' else fit(F[nm],g!=te)[0];o.append(score(z,g==te));t=np.quantile(z[(g==te)&(k=='None')],.95);sm.append(np.mean(z[(g==te)&(np.isin(k,['ctl','sctl']))]>t))
        o=np.array(o);print(f'{nm:8} fp5',(o.mean(0)[0]*100).round().astype(int),f'{o[:,0].mean()*100:.1f}','fp12',(o.mean(0)[1]*100).round().astype(int),f'{o[:,1].mean()*100:.1f}','same@5',np.round(np.array(sm)*100))
