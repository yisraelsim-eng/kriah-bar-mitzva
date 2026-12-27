import onnxruntime as o,numpy as np,soundfile as sf,json,sys,os
mode=sys.argv[1];th=int(sys.argv[2]);names=sys.argv[3:]
so=o.SessionOptions();so.intra_op_num_threads=th;s=o.InferenceSession('q4.onnx',so);A=json.load(open('al_sy.json'))
def rd(f,a,b): x,_=sf.read(f'wav/{f}.wav',start=int(a*16000),stop=int(b*16000),dtype='f4');return x/(x.std()+1e-6)
P5=rd('Reeh-5',20,30)
for n in names:
    j=json.load(open(f'syn/{n}.json'));ids=A[n]['ids'];mk=j['marks'];N=len(j['log']);meta=[];i=0
    while i<N and (len(sys.argv)<0 or i<90):
        e=i+1
        while e<N and ids[e][0]==ids[i][0] and e-i<7: e+=1
        x=rd(n,max(0,mk[i]-.15),mk[e]+.1)
        import subprocess
        FX={'t13':'atempo=1.3','t16':'atempo=1.6','low':'asetrate=13600,aresample=16000,atempo=1.176','lowt':'asetrate=13600,aresample=16000,atempo=1.53'}
        if mode in FX: x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar','16000','-ac','1','-i','-','-af',FX[mode],'-ar','16000','-ac','1','-f','f32le','-'],input=(x*.1).astype('<f4').tobytes(),capture_output=True).stdout,'<f4')
        if mode=='none' or mode in FX: pre=np.zeros(0,'f4')
        elif mode=='prime': pre=np.r_[P5,np.zeros(4800,'f4')]
        elif mode=='self': pre=np.r_[x,np.zeros(4800,'f4')]
        elif mode in('prev','far','far6'):
            q=max(0,mk[i]-.15);y=rd(n,max(0,q-12),q) if mode=='prev' and q>=6 else rd(n,mk[100],mk[100]+(6 if mode=='far6' else 12));pre=y if mode[:3]=='far' or q>=6 else np.r_[y,np.zeros(1600,'f4')]
        elif mode in('teach','teachself'):
            q=json.load(open('al.json'))[j['src']]['marks'];y=rd(j['src'],max(0,q[i]-.1),q[e]);pre=np.r_[y,np.zeros(3200,'f4')]
        elif mode=='pad': pre=np.zeros(8000,'f4')
        pre=pre[:len(pre)//320*320];g=np.r_[pre,x].astype('f4')
        if mode=='pad': g=np.r_[g,np.zeros(8000,'f4')]
        g=(g-g.mean())/(g.std()+1e-6)
        L,H=s.run(None,{'x':g[None]});k=len(pre)//320;z=len(x)//320+1;L=L[0][k:k+z];H=H[0][k:k+z];L=L-np.logaddexp.reduce(L,1,keepdims=True)
        f=f'ctx/{mode}_{n}_{i}';L.astype('<f4').tofile(f+'.f32');H.astype('<f4').tofile(f+'.h');x.astype('<f4').tofile(f+'.x');meta.append([i,e]);i=e
    json.dump(meta,open(f'ctx/{mode}_{n}.json','w'))
