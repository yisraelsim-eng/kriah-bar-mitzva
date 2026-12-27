import warnings;warnings.filterwarnings('ignore')
import numpy as np,json,glob,os
from sklearn.linear_model import LogisticRegression as LR
D={}
for f in glob.glob('pd/*.json'):
    n=os.path.basename(f)[:-5];m=json.load(open(f));D[n]=(m,np.fromfile(f'pd/{n}.v','<f4').reshape(-1,1024),np.fromfile(f'pd/{n}.s','<f4').reshape(-1,1042))
SRC={n:json.load(open(f'syn/{n}.json'))['src'] for n in D if n.startswith('sy_')}
TEST=['sy_H_boy','sy_5_man','sy_1_boy','sy_6_kid']
def sets(test,cfg):
    s=SRC[test];tr=[n for n in D if n!=test and n!=s and SRC.get(n)!=s and not n.startswith('sy_m') and n not in('xh_KiTeitzei',)]
    if cfg=='nosyn': tr=[n for n in tr if not n.startswith('sy_')]
    if cfg=='beeri': tr=[n for n in tr if n.startswith(('nar','chant'))]
    return tr
def fitv(tr,C):
    X=np.concatenate([D[n][1] for n in tr]);y=np.array([m[3] for n in tr for m in D[n][0]['vm']]);w=np.array([6. if m[2]!=m[3] else 1. for n in tr for m in D[n][0]['vm']])
    mu,sd=X.mean(0),X.std(0)+1e-6;c=LR(C=C,max_iter=200).fit((X-mu)/sd,y,sample_weight=w);W=c.coef_/sd;return W,c.intercept_-W@mu,list(c.classes_)
def fits(tr,C,ax=3.,cols=None):
    X=np.concatenate([D[n][2] for n in tr]);y=np.array([m[2] for n in tr for m in D[n][0]['sm']]);w=np.array([4. if m[1]!=m[2] else 1. for n in tr for m in D[n][0]['sm']])*np.where(y==1,.6,1.6)
    mu,sd=X.mean(0),X.std(0)+1e-6;sd[1024:]/=ax
    if cols=='ac': sd[:1024]=1e9
    c=LR(C=C,max_iter=200).fit((X-mu)/sd,y,sample_weight=w);W=c.coef_[0]/sd;return W,c.intercept_[0]-W@mu
if __name__=='__main__':
  for cfg,C in [('beeri',1e-2),('nosyn',1e-2),('syn',1e-2),('syn',1e-3)]:
    g=[];b=[];ex=[];gs=[];bs=[]
    for t in TEST:
        tr=sets(t,cfg);W,B,cl=fitv(tr,C);Z=D[t][1]@W.T+B
        for z,m in zip(Z,D[t][0]['vm']):
            i=cl.index(m[2]);o=max(z[j] for j in range(5) if j!=i);s=z[i]-o
            if m[2]!=m[3]: b.append(s);ex.append(cl[int(z.argmax())]==m[3])
            elif m[4] in(None,'trope'): g.append(s)
        if cfg!='beeri' or 1:
            W,B=fits(tr,C);z=D[t][2]@W+B
            for q,m in zip(z,D[t][0]['sm']):
                s=q if m[1] else -q
                if m[1]!=m[2]: bs.append(s)
                elif m[3] is None: gs.append(s)
    g,b,gs,bs=map(np.array,(g,b,gs,bs));print(cfg,C,'vowel n',len(g),len(b),'exact',np.mean(ex).round(2),[(th,(g<th).mean().round(4),(b<th).mean().round(2)) for th in(0,-1,-2,-3)])
    print('     stress n',len(gs),len(bs),[(th,(gs<th).mean().round(3),(bs<th).mean().round(2)) for th in(0,-1,-2,-3)])
