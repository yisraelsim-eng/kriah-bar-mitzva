import json,subprocess,io,sys,random
import numpy as np, soundfile as sf, pyworld as pw
from scipy.signal import resample_poly
from concurrent.futures import ProcessPoolExecutor
S=sys.argv[1]
C={'סוף פסוק':[2,0,-3,-5],'אתנחתא':[0,3,-2],'סגול':[0,5,3,5],'זקף קטון':[0,4,2],'זקף גדול':[2,6,2],'טפחא':[0,-2,1],'רביע':[5,3,1,-1],'זרקא':[0,2,5,2],
'פשטא':[0,0,4],'יתיב':[4,0],'תביר':[3,0,-4],'אזלא (גרש)':[2,7,4],'גרשיים':[4,7],'תלישא גדולה':[5,7,3],'פזר':[2,5,3,7,4],'מונח לגרמיה':[2,0,2],
'מונח':[0,0],'מהפך':[3,0],'מרכא':[0,-1],'דרגא':[4,2,0,-2],'קדמא':[0,3],'תלישא קטנה':[2,5,1],'שלשלת':[0,3,0,4,1,5],'קרני פרה':[0,5,0,6],'ירח בן יומו':[0,2]}
names=list(C)
def cont(name,n): c=C.get(name,[0,0]); return np.interp(np.linspace(0,1,n),np.linspace(0,1,len(c)),c)
def say(t,voice,speed):
    b=subprocess.run(['espeak-ng','-v',voice,'-s',str(speed),'-a','120','--stdout',t],capture_output=True).stdout
    x,r=sf.read(io.BytesIO(b)); x=resample_poly(x,16000,r)
    e=np.where(np.abs(x)>.01)[0]; return x[e[0]:e[-1]+1] if len(e) else x[:800]
def sing(x,contour,base,stretch,rng):
    x=x.astype(np.float64); f0,t=pw.dio(x,16000); f0=pw.stonemask(x,f0,t,16000); sp=pw.cheaptrick(x,f0,t,16000); ap=pw.d4c(x,f0,t,16000)
    n=max(8,int(len(f0)*stretch)); ix=np.minimum((np.linspace(0,len(f0)-1,n)).astype(int),len(f0)-1)
    k=cont(contour,n)+0.25*np.sin(2*np.pi*5.5*np.arange(n)*.005)
    f=np.where(f0[ix]>0,base*2**(k/12),0)
    return pw.synthesize(f,sp[ix].copy(),ap[ix].copy(),16000)
def make(a):
    vi,v,kind=a; rng=random.Random(f'{vi}{kind}'); 
    teacher=kind=='T'; voice='es+m3' if teacher else 'es+f3'; base=125 if teacher else 235
    out=[np.zeros(int(16000*rng.uniform(.3,.7)))]; pos=len(out[0]); marks=[]; lab=[]
    for i,(t,tr,w) in enumerate(v['w']):
        name=tr; l='ok'
        if kind=='E':
            r=rng.random()
            if r<.15:
                a0=cont(tr,40); 
                opts=[n for n in names if np.abs((cont(n,40)-a0)).mean()>3]; name=rng.choice(opts); l='mel'
            elif r<.20: l='skip'
        marks.append(pos/16000); lab.append(l)
        if l=='skip': continue
        x=sing(say(t,voice,150 if teacher else 175),name,base*2**((0 if teacher else rng.gauss(0,.4)-0.05*i)/12),1.3*(1 if teacher else rng.uniform(.8,1.25)),rng)
        out.append(x); pos+=len(x)
        g=rng.uniform(.0,.03) if tr in('מונח','מהפך','מרכא','דרגא','קדמא','תלישא קטנה') else rng.uniform(.02,.35)
        out.append(np.zeros(int(g*16000))); pos+=int(g*16000)
    marks.append((pos-int(g*16000))/16000 if lab[-1]!='skip' else pos/16000)
    out.append(np.zeros(6400)); x=np.concatenate(out); x=x/np.abs(x).max()*.5+np.random.default_rng(vi).normal(0,.0025 if teacher else .004,len(x))
    np.asarray(x,'<f4').tofile(f'{S}/out/{vi}{kind}.f32'); return f'{vi}{kind}',{'marks':marks,'lab':lab}
if __name__=='__main__':
    import os; os.makedirs(f'{S}/out',exist_ok=True)
    V=json.load(open(f'{S}/in.json'))
    with ProcessPoolExecutor() as p: json.dump(dict(p.map(make,[(i,v,k) for i,v in enumerate(V) for k in 'TGE'])),open(f'{S}/meta.json','w'))
