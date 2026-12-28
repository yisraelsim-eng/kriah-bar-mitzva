# mk6.py out.json mlpw spec... ; spec = big:off:name או small:off:name . בלי out ('-') רק מדידה
import sys,os,json,base64,numpy as np
OUT,MW,SP=sys.argv[1],float(sys.argv[2]),[a.split(':') for a in sys.argv[3:]];sys.argv=['fa.py','c3'];os.chdir('../v7');sys.path.insert(0,'.');exec(open('fa.py').read().split("if __name__=='__main__'")[0]);TA=json.load(open('tr_a.json'));os.chdir('../v8')
src=open('ptn.py').read();i=src.index("def rep(nm");exec(src[i:src.index("def full(nm")])
import torch;dur=np.array([q['w1']-q['w0'] for q in R]);Pm=fit(ZT);L=MW*(adapt(Z,Pm)+1.5*Z);W=1/len(SP);parts=[];layers=[]
R6=lambda a:[float('%.6g'%v) for v in np.asarray(a).ravel()]
q=lambda a:(lambda a,s:dict(s=float('%.8g'%s),d=base64.b64encode(np.round(a/s).astype('<i2').tobytes()).decode()))(np.asarray(a,float).ravel(),float(np.abs(a).max())/32767+1e-12)
fj=lambda P,w:dict(m=[R6(v) for v in P[0]],Pb=q(P[1]),Pw=q(P[2]),w=w)
parts.append(dict(at=0,u=0,w=MW,fit=fj(Pm,1.5)));at=22;SC=[]
for m,off,f in SP:
    d=np.load(f+'.npz');P=fit(np.c_[d['et'],d['ut']]);s=adapt(np.c_[d['ee'],d['ue']],P)+d['ue'];SC.append(s);L=L+W*s;parts.append(dict(at=at,u=32,w=W,fit=fj(P,1.)));at+=54
    t={k_:v.float().numpy() for k_,v in torch.load(f+'.npz.pt' if os.path.exists(f+'.npz.pt') else f+'.pt').items()};la=lambda p:dict(n1w=q(t[p+'.n1.weight']),n1b=q(t[p+'.n1.bias']),qw=q(t[p+'.q.weight']),qb=q(t[p+'.q.bias']),ow=q(t[p+'.o.weight']),ob=q(t[p+'.o.bias']),n2w=q(t[p+'.n2.weight']),n2b=q(t[p+'.n2.bias']),iw=q(t[p+'.i.weight']),ib=q(t[p+'.i.bias']),pw=q(t[p+'.p.weight']),pb=q(t[p+'.p.bias']))
    layers.append(dict(off=int(off),pw=q(t['p.weight']),pb=q(t['p.bias']),pe=q(t['pe']),hw=q(t['h.weight']),hb=q(t['h.bias']),lay=[la('A'),la('B')],ew=q(t['e.weight']),eb=q(t['e.bias']),uw=q(t['u.weight']),ub=q(t['u.bias'])))
rep('mean layers',sum(SC)*W);rep('final',L)
for a in(.3,.5): rep(f'final/dur^{a}',L/(np.clip(dur,.4,3)**a)[:,None])
np.save(OUT.replace('.json','')+'_s.npy' if OUT!='-' else '/dev/shm/x.npy',marg(L))
if OUT!='-': json.dump(dict(cls=TA['cls'],mu=TA['mu'],sd=TA['sd'],nets=TA['nets'],layers=layers,parts=parts),open(OUT,'w'),ensure_ascii=False);print(OUT,os.path.getsize(OUT)/1e6,'MB')
