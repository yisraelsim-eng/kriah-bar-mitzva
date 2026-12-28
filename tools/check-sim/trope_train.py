# ptn6.py big|small out seed iters my(0|1) : רשת הטעמים הסופית. קלט: tx_<m>_*.npy
import sys,os,json,numpy as np,torch,torch.nn as nn,torch.nn.functional as F,time,glob
MD,out,SEED,EP,MY=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]),int(sys.argv[5]);sys.argv=['fa.py','c3'];os.chdir('../v7');sys.path.insert(0,'.');exec(open('fa.py').read().split("if __name__=='__main__'")[0]);os.chdir('../v8')
torch.manual_seed(SEED);torch.set_num_threads(int(os.environ.get('TH','1')));rg=np.random.default_rng(SEED);C=22
ld=lambda f:torch.tensor(np.nan_to_num(np.load(f).astype('f4')))
FX=[ld(f)[torch.tensor(ok)] for f in sorted(glob.glob(f'tx_{MD}_train*.npy'))];hT=torch.tensor([float(m[3]) for m in np.array(M,object)[ok]]);fe=ld(f'tx_{MD}_test0.npy')[torch.tensor(k)];he=torch.tensor([float(bool(q['haf'])) for q in R]);Y=torch.tensor(y);rd=np.array(r)
if MY:
    L=json.load(open('my_lab.json'));G=[ld(f) for f in sorted(glob.glob(f'tx_{MD}_my*.npy'))];g=np.array([i for i,q in enumerate(L) if q[2]>=0]);FX=[torch.cat([f,G[min(i,len(G)-1)][g]]) for i,f in enumerate(FX)];Y=torch.cat([Y,torch.tensor([L[i][2] for i in g])]);hT=torch.cat([hT,torch.tensor([float(L[i][3]) for i in g])]);rd=np.r_[rd,['my']*len(g)]
RS=sorted(set(rd));cnt=np.bincount(Y.numpy(),minlength=C)+20.;cw=torch.tensor((cnt/cnt.sum())**-.4,dtype=torch.float32);cw/=cw.mean()
class Lay(nn.Module):
    def __init__(s,D,H): super().__init__();s.n1=nn.LayerNorm(D);s.q=nn.Linear(D,3*D);s.o=nn.Linear(D,D);s.n2=nn.LayerNorm(D);s.i=nn.Linear(D,H);s.p=nn.Linear(H,D)
    def forward(s,x):
        B,T,D=x.shape;q,k_,v=[a.view(B,T,4,D//4).transpose(1,2) for a in s.q(s.n1(x)).chunk(3,-1)];dr=lambda z:F.dropout(z,.2,s.training)
        x=x+dr(s.o(F.scaled_dot_product_attention(q,k_,v).transpose(1,2).reshape(B,T,D)));return x+dr(s.p(dr(F.relu(s.i(s.n2(x))))))
class N(nn.Module):
    def __init__(s,S=2,D=int(os.environ.get('DM','128')),E=32):
        super().__init__();s.p=nn.Linear(S*64,D);s.pe=nn.Parameter(torch.randn(18,D)*.02);s.h=nn.Linear(1,D);s.A=Lay(D,2*D);s.B=Lay(D,2*D);s.e=nn.Linear(2*D,E);s.u=nn.Linear(2*D,C);s.m=nn.Parameter(torch.randn(C,E)*.3);s.k=nn.Parameter(torch.tensor(1.));s.sc=nn.Parameter(torch.tensor(-1.))
    def forward(s,f,h):
        if s.training: f=f+torch.randn_like(f)*.1;f=f*(torch.rand(len(f),1,f.shape[2],1)>.12)
        x=torch.cat([s.p(F.dropout(f.flatten(2),.2,s.training))+s.pe,s.h(h[:,None])[:,None]],1);x=s.B(s.A(x));x=F.dropout(torch.cat([x[:,:18].mean(1),x[:,18]],1),.3,s.training);return s.e(x),s.u(x)
net_=N();opt=torch.optim.AdamW(net_.parameters(),1.5e-3,weight_decay=.05);IX={q:np.where(rd==q)[0] for q in RS};pr=np.array([len(IX[q])**.3 for q in RS])
if MY: pr[RS.index('my')]*=2
pr/=pr.sum();T0=time.time();av=0
for it in range(EP):
    for g in opt.param_groups: g['lr']=1.5e-3*min(1,(it+1)/100)*(.02+.98*.5*(1+np.cos(np.pi*it/EP)))
    q=RS[rg.choice(len(RS),p=pr)];I=torch.tensor(rg.choice(IX[q],min(256,len(IX[q])),False));e,u=net_(FX[rg.integers(len(FX))][I],hT[I]);yy=Y[I];ns=int(rg.integers(10,170));s,t=slice(0,ns),slice(ns,None);O=F.one_hot(yy[s],C).float();K=net_.k.exp();pm=(K*net_.m+O.T@e[s])/(K+O.sum(0)[:,None]);d=-(torch.cdist(e[t],pm)**2)*net_.sc.exp()
    l=F.cross_entropy(u,yy,weight=cw,label_smoothing=.05)+F.cross_entropy(d,yy[t],weight=cw)+F.cross_entropy(d+u[t],yy[t],weight=cw);opt.zero_grad();l.backward();nn.utils.clip_grad_norm_(net_.parameters(),1.);opt.step();av+=float(l.detach())
    if (it+1)%200==0: print(it+1,f'{time.time()-T0:.0f}s loss {av/200:.2f}',flush=True);av=0
net_.eval()
with torch.no_grad(): ev=lambda f,h:[torch.cat(q).numpy().astype(float) for q in zip(*[net_(f[i:i+512],h[i:i+512]) for i in range(0,len(f),512)])];et,ut=ev(FX[0],hT);ee,ue=ev(fe,he)
ls=lambda a:a-np.logaddexp.reduce(a,1,keepdims=True);ut,ue=ls(ut),ls(ue);n0=len(y);np.savez(out,et=et[:n0],ut=ut[:n0],ee=ee,ue=ue);torch.save(net_.state_dict(),out+'.pt');src=open('ptn.py').read();i=src.index("def rep(nm");exec(src[i:src.index("def full(nm")])
rep('direct',ue);rep('e,u',adapt(np.c_[ee,ue],fit(np.c_[et[:n0],ut[:n0]]))+ue);print('PTEND')
