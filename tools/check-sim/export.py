# ייצוא הבדיקות לקובץ data/probe.json
from train import *
import base64
tr=[n for n in D if n!='xh_KiTeitzei'];W,B,cl=fitv(tr,1e-3);w,b=fits(tr,1e-3);assert ''.join(cl)=='aeiou'
q=lambda a:(lambda s:dict(s=float(s),d=base64.b64encode(np.round(a/s).astype('<i2').tobytes()).decode()))(np.abs(a).max()/32767)
json.dump(dict(vw=q(W.ravel()),vb=B.tolist(),sw=q(w[:1024]),sx=w[1024:].tolist(),sb=float(b)),open('../../data/probe.json','w'))
print(len(tr),W.shape)
