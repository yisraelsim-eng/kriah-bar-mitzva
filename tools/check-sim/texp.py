# אימון סופי של רשת הטעמים וייצוא ל-data/trope.json. texp.py rows out [exclude-reader,...]
import sys,json,base64,numpy as np
A=sys.argv[:];sys.argv=[A[0],A[1]];from tt import *
ex=A[3].split(',') if len(A)>3 and A[3] else [];tr=~np.isin(rd,ex)&~np.isin(n,ex);H=int(A[4]) if len(A)>4 else 128
f,cls,mu,sd,N=train(tr,H)
q=lambda a:(lambda a,s:dict(s=float(s),d=base64.b64encode(np.round(a/s).astype('<i2').tobytes()).decode()))(a.detach().numpy().ravel(),float(a.detach().abs().max())/32767)
json.dump(dict(cls=cls,mu=[round(float(v),3) for v in mu],sd=[round(float(v),3) for v in sd],nets=[dict(w1=q(x[1].weight),b1=q(x[1].bias),w2=q(x[4].weight),b2=q(x[4].bias)) for x in N]),open(A[2],'w'),ensure_ascii=False);print(len(cls),'classes',tr.sum(),'rows',__import__('os').path.getsize(A[2]))
np.save('/dev/shm/tchk.npy',f(X[:5]))
