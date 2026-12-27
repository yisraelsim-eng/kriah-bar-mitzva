import numpy as np,onnxruntime as o,soundfile as sf,sys,os
so=o.SessionOptions();so.intra_op_num_threads=4;s=o.InferenceSession('q4.onnx',so)
def run(x):
    LL=[];HH=[];C=20*16000;P=16000
    for a in range(0,len(x),C):
        b0=max(0,a-P);b1=min(len(x),a+C+P);g=x[b0:b1].astype('f4');g=(g-g.mean())/(g.std()+1e-6)
        if len(g)<1600: continue
        L,H=s.run(None,{'x':g[None]});L=L[0];L=L-np.logaddexp.reduce(L,1,keepdims=True)
        i=(a-b0)//320;j=len(L) if b1==len(x) else i+C//320;LL.append(L[i:j]);HH.append(H[0][i:j].astype('f2'))
    return np.concatenate(LL).astype('f4'),np.concatenate(HH)
for f in sys.argv[1:]:
    n='h/'+os.path.basename(f)[:-4]
    if os.path.exists(n+'.npz'): continue
    x,_=sf.read(f);L,H=run(x);np.savez(n,e=L,h=H,dur=len(x)/16000);print(n,flush=True)
