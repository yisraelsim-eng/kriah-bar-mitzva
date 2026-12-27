# פליטת הסתברויות לכל קובץ, בקצב נתון. em.py ckpt|base tempo out files...
import torch,numpy as np,sys,os,subprocess,time,soundfile as sf
from model import W
from concurrent.futures import ThreadPoolExecutor
def tempo(x,t): return x if t==1 else np.frombuffer(subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar','16000','-ac','1','-i','-','-af',f'atempo={t}','-f','f32le','-'],input=x.astype('f4').tobytes(),capture_output=True).stdout,'f4').copy()
def load(c):
    if c=='base':
        k=np.load('../pt/keep.npy');sd=torch.load('base.pt');sd['hd.weight']=sd['hd.weight'][k];sd['hd.bias']=sd['hd.bias'][k]
    else: sd=torch.load(c)
    w=W(len(sd['hd.bias']));w.load_state_dict(sd);return w.eval()
C,P=20*16000,2*16000
@torch.inference_mode()
def emit(w,x,B=6):
    J=[];T=len(x)//320
    for a in range(0,len(x),C):
        if a and len(x)-a<1600: break
        b0=max(0,a-P);b1=min(len(x),a+C+P);g=x[b0:b1];J.append(((a-b0)//320,g,b1==len(x)))
    J.sort(key=lambda j:0);out=[None]*len(J);order=sorted(range(len(J)),key=lambda i:len(J[i][1]))
    for q in range(0,len(J),B):
        ix=order[q:q+B];L=max(len(J[i][1]) for i in ix);X=np.zeros((len(ix),L),'f4');n=[]
        for r,i in enumerate(ix): g=J[i][1];X[r,:len(g)]=(g-g.mean())/(g.std()+1e-6);n.append((len(g)-80)//320)
        with torch.autocast('cpu',torch.bfloat16): l,_=w(torch.tensor(X),torch.tensor(n))
        l=l.float().log_softmax(-1).numpy()
        for r,i in enumerate(ix): s=J[i][0];e=n[r] if J[i][2] else s+C//320;out[i]=l[r,s:e]
    return np.concatenate(out)
if __name__=='__main__':
    w=load(sys.argv[1]);t=float(sys.argv[2]);o=sys.argv[3];os.makedirs(o,exist_ok=True);fs=[f for f in sys.argv[4:] if not os.path.exists(f'{o}/{os.path.basename(f)[:-4]}.npy')]
    t0=time.time();sec=0
    with ThreadPoolExecutor(1) as ex:
        rd=lambda f:tempo(sf.read(f,dtype='float32')[0],t);fut=[ex.submit(rd,f) for f in fs[:2]]
        for i,f in enumerate(fs):
            x=fut[i].result();fut[i]=None
            if i+2<len(fs): fut.append(ex.submit(rd,fs[i+2]))
            e=emit(w,x);np.save(f'{o}/{os.path.basename(f)[:-4]}',e.astype('f2'));sec+=len(x)/16000
            if i%10==0: print(i,len(fs),f'{sec/60:.0f}m audio {time.time()-t0:.0f}s',flush=True)
