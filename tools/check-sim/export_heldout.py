import warnings;warnings.filterwarnings('ignore')
import base64,sys
from train import *
q=lambda a:(lambda s:dict(s=float(s),d=base64.b64encode(np.round(a/s).astype('<i2').tobytes()).decode()))(np.abs(a).max()/32767)
for s in ['Reeh-1','Reeh-H','Reeh-5','Reeh-6','Reeh-2']:
    tr=[n for n in D if n!='xh_KiTeitzei' and n!=s and SRC.get(n)!=s and n!='sy_r2'];W,B,cl=fitv(tr,1e-3);w,b=fits(tr,1e-3)
    json.dump(dict(vw=q(W.ravel()),vb=B.tolist(),sw=q(w[:1024]),sx=w[1024:].tolist(),sb=float(b)),open(f'probe_{s}.json','w'));print(s,len(tr))
