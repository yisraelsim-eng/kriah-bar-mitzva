import torch,numpy as np,json,soundfile as sf,subprocess,time,os,sys,random,math
from concurrent.futures import ThreadPoolExecutor
from m import W
from spl import Pool,edit
EDIT=float(os.environ.get('EDIT','0'));POOL=None
AL=sys.argv[1];INIT=sys.argv[2];OUT=sys.argv[3];MINS=float(sys.argv[4]);LR=float(sys.argv[5]) if len(sys.argv)>5 else 3e-5
SEC=float(os.environ.get('SEC','28'));FRZ=int(os.environ.get('FRZ','0'));KP=os.environ.get('SHUF','.3');seed=int(os.environ.get('SEED','0'));rng=random.Random(seed);nr=np.random.default_rng(seed)
A={};stamp=0;WAV={}
def reload():
    global A,stamp
    s=os.path.getmtime(AL)
    if s!=stamp: stamp=s;A={k:v for k,v in json.load(open(AL)).items() if k[:2] not in('my','wi','ar')};prep();mkpool()
def mkpool():
    global POOL
    if EDIT:
        POOL=Pool(A,wav,lambda n:n.rsplit('-',1)[0].split('_')[0]+(n.split('_')[1].split('-')[0] if n[:2]=='pt' else ''))
import threading;LK=threading.Lock();EDR=float(os.environ.get('EDR','.18'));SEG=[]
def wav(n):
    if n not in WAV: WAV[n]=(sf.read(f'../{A[n]["src"]}/{n}.wav',dtype='float32')[0]*32767).astype('i2')
    return WAV[n]
def prep():
    global SEG;SEG=[];TH=float(os.environ.get('TH','-2.2'))
    for n,a in A.items():
        m,lp,U=a['m'],a['lp'],len(a['lp']);i=0
        while i<U:
            if lp[i]<TH*1.8: i+=1;continue
            j=i;L=rng.uniform(3,13)
            while j<U and lp[j]>=TH*1.8 and m[j+1]-m[i]<L: j+=1
            if j==i: j=i+1
            if j-i>=2 and np.mean(lp[i:j])>TH and m[j]-m[i]<18 and (m[j]-m[i])/(j-i)<3: SEG.append((n,i,j))
            i=j
    rng.shuffle(SEG);print('segments',len(SEG),'hours',round(sum(A[n]['m'][j]-A[n]['m'][i] for n,i,j in SEG)/3600,2),flush=True)
def cut(n,i,j):
    x=wav(n);m=A[n]['m'];return x[int(max(0,m[i]-.03)*16000):int((m[j]+.03)*16000)].astype('f4')/32767
def fade(p):
    k=160;r=np.linspace(0,1,k,dtype='f4')
    for q in p:
        if len(q)>2*k: q[:k]*=r;q[-k:]*=r[::-1]
    return np.concatenate(p)
def aug(x,sp):
    sp=bool(sp)
    # גובה וצבע קול (דגימה מחדש), קצב, מסנן, רעש
    p=nr.uniform(.82,1.3) if nr.random()<.7 else 1.;t=nr.uniform(.85,1.7) if not sp else nr.uniform(.6,1.15)
    af=f'asetrate={int(16000*p)},aresample=16000,atempo={min(2,max(.5,t/p)):.3f}'
    if nr.random()<.4: af+=f',highpass=f={nr.uniform(60,250):.0f}'
    if nr.random()<.4: af+=f',lowpass=f={nr.uniform(3000,7500):.0f}'
    if nr.random()<.3: af+=f',equalizer=f={nr.uniform(300,3500):.0f}:t=q:w=1:g={nr.uniform(-9,9):.1f}'
    if nr.random()<.25: af+=f',aecho=0.8:0.8:{nr.uniform(15,60):.0f}:{nr.uniform(.1,.35):.2f}'
    y=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-threads','1','-f','f32le','-ar','16000','-ac','1','-i','-','-af',af,'-f','f32le','-ar','16000','-'],input=x.astype('f4').tobytes(),capture_output=True,env={'PATH':os.environ['PATH']}).stdout,'f4').copy()
    if nr.random()<.6: y=y+nr.normal(0,1,len(y)).astype('f4')*y.std()*10**(-nr.uniform(12,45)/20)
    return (y-y.mean())/(y.std()+1e-6)
def item(s):
    n,i,j=s;P=A[n]['ph'];r=nr.random()
    if EDIT and r>1-EDIT and 'pt' in A[n]:
        pre=n.rsplit('-',1)[0]
        with LK:
            for q in [k for k in A if k.rsplit('-',1)[0]==pre and k[0]!='l'][:6]+[n]: POOL.add(q)
        x,y,_=edit(POOL,n,i,j,nr,EDR,float(os.environ.get('MV','0')));return aug(x,n[0]in'lb'),y
    if r<float(KP):
        # מילים בסדר אקראי: שהמודל לא ילמד לנחש לפי הפסוק
        U=len(P);lp=A[n]['lp'];w=[int(k) for k in nr.integers(0,U,(j-i)*2) if lp[k]>-1.5 and A[n]['m'][k+1]-A[n]['m'][k]<4][:j-i]
        if len(w)>1: return aug(fade([cut(n,k,k+1) for k in w]),n[0]in'lb'),[p for k in w for p in P[k]]
    return aug(cut(n,i,j),n[0]in'lb'),[p for k in range(i,j) for p in P[k]]
def batches():
    while True:
        reload();S=[SEG[k] for k in nr.permutation(len(SEG))[:400]];S.sort(key=lambda s:A[s[0]]['m'][s[2]]-A[s[0]]['m'][s[1]]);B=[];q=[];
        for s in S:
            d=A[s[0]]['m'][s[2]]-A[s[0]]['m'][s[1]]
            if q and (len(q)+1)*d>SEC*1.2: B.append(q);q=[]
            q.append(s)
        B.append(q);rng.shuffle(B);yield from B
def coll(q):
    I=[item(s) for s in q];I=[(x,y) for x,y in I if (len(x)-80)//320>len(y)*1.3];L=int(np.ceil(max(len(x) for x,_ in I)/16000))*16000;X=np.zeros((len(I),L),'f4')
    for r,(x,_) in enumerate(I): X[r,:len(x)]=x
    return torch.tensor(X),torch.tensor([(len(x)-80)//320 for x,_ in I]),[y for _,y in I]
if __name__=='__main__':
    sys.path.insert(0,'.')
    PH=['']+list('bvgdhzxtyklmnspfcrS')+list('aeiou')+list('AEIOU')+['@']
    if INIT=='base':
        sd=torch.load('base.pt');keep=np.load('../pt/keep.npy');SY=['',' ',*'ןעפצגאץךרקדזנחהלוםכשמסטביףת'];M=dict(b='ב',v='בו',g='ג',d='ד',h='ה',z='ז',x='חכ',t='תט',y='י',k='קכ',l='ל',m='מ',n='נ',s='ס',p='פ',f='פ',c='צ',r='ר',S='ש')
        Wt=sd['hd.weight'][keep];Bt=sd['hd.bias'][keep];nw=torch.zeros(len(PH),1024);nb=torch.full((len(PH),),float(Bt[2:].mean()));nw[:]=Wt[2:].mean(0)
        nw[0]=Wt[0];nb[0]=Bt[0]
        for k,v in M.items(): ix=[SY.index(c) for c in v];nw[PH.index(k)]=Wt[ix].mean(0);nb[PH.index(k)]=Bt[ix].mean()
        sd['hd.weight']=nw;sd['hd.bias']=nb
    else: sd=torch.load(INIT)
    w=W(len(PH));w.load_state_dict(sd);del sd;import gc;gc.collect();w.train();hd=[];body=[]
    for k,p in w.named_parameters():
        if k.startswith('hd'): hd.append(p)
        elif k.startswith(('L.','ln')) and not (k.startswith('L.') and int(k.split('.')[1])<FRZ): body.append(p)
        else: p.requires_grad_(False)
    opt=torch.optim.AdamW([dict(params=body,k=1.),dict(params=hd,k=10. if INIT=='base' else 2.)],lr=LR,weight_decay=.01,betas=(.9,.98),foreach=True);ctc=torch.nn.CTCLoss(blank=0,zero_infinity=True,reduction='none')
    T0=time.time();it=0;avg=None;ex=ThreadPoolExecutor(2);g=batches();Q=[ex.submit(coll,next(g)) for _ in range(4)];last=T0;sec=0
    ACC=int(os.environ.get('ACC','2'));mi=0;gn=0.
    while (el:=time.time()-T0)<MINS*60:
        tq=time.time();X,n,Y=Q.pop(0).result();wt=time.time()-tq;Q.append(ex.submit(coll,next(g)))
        fr=el/(MINS*60);lr=LR*min(1,(it+1)/60)*(.05+.95*.5*(1+math.cos(math.pi*fr)))
        for q in opt.param_groups: q['lr']=lr*q['k']
        with torch.autocast('cpu',torch.bfloat16):
            with torch.no_grad(): f=w.front(X)
            for b in range(len(n)):
                for _ in range(max(1,int(n[b])//250)): a=int(nr.integers(0,max(1,int(n[b])-12)));f[b,a:a+int(nr.integers(1,9))]=0
            l=w.hd(w.body(f,n))
        ls=ctc(l.float().log_softmax(-1).transpose(0,1),torch.tensor([p for y in Y for p in y]),n,torch.tensor([len(y) for y in Y]))
        loss=ls.sum()/sum(len(y) for y in Y);(loss/ACC).backward();mi+=1
        if mi%ACC==0: gn=float(torch.nn.utils.clip_grad_norm_(body+hd,1.));opt.step();opt.zero_grad();it+=1
        sec+=float(n.sum())/50;avg=float(loss.detach()) if avg is None else .97*avg+.03*float(loss.detach())
        if mi%ACC==0 and (it<4 or it%20==0): print(it,open('/proc/self/statm').read().split()[1][:-5] or 0,f'{el/60:.1f}m loss {avg:.3f} gn {gn:.2f} wait {wt:.1f} audio {sec/3600:.2f}h',flush=True)
        if time.time()-last>300: last=time.time();torch.save(w.state_dict(),OUT)
    torch.save(w.state_dict(),OUT);print('done',it)
