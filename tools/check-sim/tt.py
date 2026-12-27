import torch,numpy as np,json,sys,base64
from collections import Counter
torch.manual_seed(0);torch.set_num_threads(int(__import__('os').environ.get('NT','4')))
M=json.load(open(sys.argv[1]+'.json'));X=np.fromfile(sys.argv[1]+'.f32','<f4').reshape(len(M),-1);X[~np.isfinite(X)]=0
n=np.array([m[0] for m in M]);t=np.array([m[2] for m in M]);haf=np.array([m[3] for m in M]);rd=np.array([a.rsplit('-',1)[0] if a[:2]!='my' else 'my' for a in n])
D=X.shape[1];pit=np.zeros(D,bool);pit[:52]=1;dur=np.zeros(D,bool);dur[57:61]=1
def train(tr,H=128,ep=60,seeds=3,wd=1e-2,drop=.3):
    cnt=Counter(t[tr]);cls=sorted(c for c,k in cnt.items() if k>=12);k=tr&np.isin(t,cls);x=X[k];y=np.array([cls.index(a) for a in t[k]]);mu,sd=x.mean(0),x.std(0)+.3
    pr=np.bincount(y,minlength=len(cls))/len(y);rw=Counter(rd[k]);w=np.array([min(3,(len(y)/len(rw)/rw[r])**.5) for r in rd[k]])*(pr[y]**-.4);w/=w.mean();N=[]
    x=torch.tensor(x);y=torch.tensor(y);w=torch.tensor(w,dtype=torch.float32);mu_,sd_=torch.tensor(mu),torch.tensor(sd);P=torch.tensor(pit);Q=torch.tensor(dur)
    for s in range(seeds):
        torch.manual_seed(s);net=torch.nn.Sequential(torch.nn.Dropout(.1),torch.nn.Linear(D,H),torch.nn.ReLU(),torch.nn.Dropout(drop),torch.nn.Linear(H,len(cls)));B=256;st=ep*len(y)//B;opt=torch.optim.AdamW(net.parameters(),3e-3,weight_decay=wd);sch=torch.optim.lr_scheduler.OneCycleLR(opt,3e-3,total_steps=st)
        for it in range(st):
            i=torch.randint(0,len(y),(B,));z=x[i];nz=z!=0;z=torch.where(P,z*(torch.rand(B,1)*.6+.72)+torch.randn(B,1)*1.,z)
            # שיפוע איטי וסטיות קטנות
            z=torch.where(Q,z+torch.randn(B,1)*.5+torch.randn(B,D)*.25,z)+torch.randn(B,D)*.35;z=torch.where(nz,z,torch.zeros(()))
            l=(torch.nn.functional.cross_entropy(net((z-mu_)/sd_),y[i],reduction='none',label_smoothing=.03)*w[i]).mean();opt.zero_grad();l.backward();opt.step();sch.step()
        net.eval();N.append(net)
    def f(a):
        with torch.no_grad(): return np.log(np.mean([torch.softmax(q((torch.tensor(a)-mu_)/sd_),1).numpy() for q in N],0)+1e-4)
    return f,cls,mu,sd,N
def ev(f,cls,te,tag):
    te=te&np.isin(t,cls)
    if te.sum()<30: return print(tag,"few")
    l=f(X[te]);y=np.array([cls.index(a) for a in t[te]]);L=l.copy();own=l[np.arange(len(y)),y];L[np.arange(len(y)),y]=-99;s=own-L.max(1)
    # שגיאה: הקורא ניגן את הטעם y, והכתוב הוא טעם אחר (לפי השכיחות)
    r=np.random.default_rng(0);p=np.bincount(y,minlength=len(cls))/len(y);b=[]
    for q in range(5):
        c=r.choice(len(cls),len(y),p=p);k=c!=y;Z=l[k].copy();c=c[k];o=Z[np.arange(len(c)),c];Z[np.arange(len(c)),c]=-99;b.append(o-Z.max(1))
    b=np.concatenate(b);print(tag,'n',len(y),f'top1 {np.mean(l.argmax(1)==y):.2f}',' '.join(f'fp{int(q*100)}%:{np.mean(b<np.quantile(s,q))*100:.0f}%(thr {np.quantile(s,q):.1f})' for q in(.02,.05,.1)),flush=True)
if __name__=='__main__':
    my=rd=='my'
    print(Counter(rd))
    for H,dp in eval(sys.argv[2] if len(sys.argv)>2 else "((128,.3),)"):
        f,c,*_=train(~my,H,drop=dp);ev(f,c,my&(haf==0),f'H{H} other readers -> Mayer torah');ev(f,c,my&(haf==1),f'H{H} -> Mayer haftara')
        for r in ('Reeh','pt_Shoftim','pt_Vayakhel'):
            f,c,*_=train((rd!=r)&~my,H,drop=dp,seeds=1);ev(f,c,(rd==r)&(haf==0),f'H{H} others -> {r}')
    # תלמיד שלומד מהקול של האתר: מוציאים עליות שלמות של אותו קורא
    te=np.isin(n,['Reeh-2','Reeh-5','Reeh-7']);f,c,*_=train(~te&~my,128,seeds=2);ev(f,c,te,'same reader, unseen aliyot')
    te=my&np.char.startswith(n.astype(str),'my_3')|my&np.char.startswith(n.astype(str),'my_5_0')|my&np.char.startswith(n.astype(str),'my_2');te&=haf==0;f,c,*_=train(~te,128,seeds=2);ev(f,c,te,'with some Mayer -> Mayer torah')
