# פליטות לקטעים קצרים כמו באתר. eg.py ckpt out names...
import torch,numpy as np,json,sys,os,soundfile as sf
from em import load
A=json.load(open('../v2/s2/al.json'));w=load(sys.argv[1]);o=sys.argv[2];os.makedirs(o,exist_ok=True);CT=float(os.environ.get('CT','0'))
for n in sys.argv[3:]:
    x=sf.read(f'../v2/s2/wav/{n}.wav',dtype='float32')[0]
    j=A[n] if n in A else json.load(open(f'../v2/s2/syn/{n}.json'));src=n if n in A else j['src'];mk=j['marks'];ids=A[src]['ids'];U=len(mk)-1;S=[];i=0
    while i<U:
        e=i
        while e<U and ids[e][0]==ids[i][0]: e+=1
        k=max(1,int(np.ceil((e-i)/7)));b=np.linspace(i,e,k+1).round().astype(int);S+=[(int(a),int(z)) for a,z in zip(b,b[1:])];i=e
    J=[]
    for a,z in S:
        t0=max(0,mk[a]-.15);t1=min(len(x)/16000,mk[z]+.15);g=x[int(t0*16000):int(t1*16000)];nc=0
        if CT: cs=(t1+25)%(len(x)/16000);cs=cs if cs+CT<len(x)/16000 and not(cs<t1 and cs+CT>t0) else (0 if t0>CT else len(x)/16000-CT);c=x[int(cs*16000):][:int(CT*50)*320];nc=len(c)//320;g=np.r_[c,g]
        J.append((a,z,t0,(g-g.mean())/(g.std()+1e-6),nc))
    out={}
    for q in range(0,len(J),6):
        B=J[q:q+6];X=np.zeros((len(B),max(len(b[3]) for b in B)),'f4');N=[(len(b[3])-80)//320 for b in B]
        for r,b in enumerate(B): X[r,:len(b[3])]=b[3]
        with torch.inference_mode(),torch.autocast('cpu',torch.bfloat16): l=w(torch.tensor(X),torch.tensor(N))[0].float().log_softmax(-1).numpy()
        for r,b in enumerate(B): e=l[r,b[4]:N[r]].astype('<f4');f=f'{o}/{n}_{b[0]}.f32';e.tofile(f)
    json.dump([[a,z,t0] for a,z,t0,_,_ in J],open(f'{o}/{n}.json','w'));print(n,len(J),flush=True)
