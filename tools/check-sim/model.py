import torch,torch.nn as nn,torch.nn.functional as F,numpy as np
class LN(nn.Module):
    def __init__(s,d): super().__init__();s.n=nn.LayerNorm(d)
class Att(nn.Module):
    def __init__(s,d=1024,h=16): super().__init__();s.h=h;s.q=nn.Linear(d,d);s.k=nn.Linear(d,d);s.v=nn.Linear(d,d);s.o=nn.Linear(d,d)
    def forward(s,x,m):
        B,T,D=x.shape;f=lambda l:l(x).view(B,T,s.h,D//s.h).transpose(1,2);return s.o(F.scaled_dot_product_attention(f(s.q),f(s.k),f(s.v),attn_mask=m).transpose(1,2).reshape(B,T,D))
class Lay(nn.Module):
    def __init__(s): super().__init__();s.n1=nn.LayerNorm(1024);s.a=Att();s.n2=nn.LayerNorm(1024);s.i=nn.Linear(1024,4096);s.p=nn.Linear(4096,1024)
    def forward(s,x,m): x=x+s.a(s.n1(x),m);return x+s.p(F.gelu(s.i(s.n2(x))))
class W(nn.Module):
    def __init__(s,K):
        super().__init__();ks=[(10,5),(3,2),(3,2),(3,2),(3,2),(2,2),(2,2)]
        s.c=nn.ModuleList([nn.Conv1d(1 if i==0 else 512,512,k,st) for i,(k,st) in enumerate(ks)]);s.cn=nn.ModuleList([nn.LayerNorm(512) for _ in ks]);s.pn=nn.LayerNorm(512);s.pj=nn.Linear(512,1024);s.pc=nn.Conv1d(1024,1024,128,padding=64,groups=16)
        s.L=nn.ModuleList([Lay() for _ in range(24)]);s.ln=nn.LayerNorm(1024);s.hd=nn.Linear(1024,K);s.ck=False
    def front(s,x):
        x=x[:,None]
        for c,n in zip(s.c,s.cn): x=F.gelu(n(c(x).transpose(1,2)).transpose(1,2))
        x=s.pj(s.pn(x.transpose(1,2)));return x
    def body(s,x,n=None):
        # n: אורכים במסגרות
        m=None
        if n is not None and (n<x.shape[1]).any():
            k=torch.arange(x.shape[1])[None]<n[:,None];x=x*k[...,None];m=k[:,None,None,:]
        x=x+F.gelu(s.pc(x.transpose(1,2))[...,:-1]).transpose(1,2)
        for l in s.L: x=l(x,m)
        return s.ln(x)
    def forward(s,x,n=None): h=s.body(s.front(x),n);return s.hd(h),h
def names():
    """שם אצלנו -> (שם ב-ONNX, האם משוחלף)"""
    import onnx;m=onnx.load('full.onnx',load_external_data=False);N={}
    ini={i.name for i in m.graph.initializer};by={}
    for n in m.graph.node:
        for x in n.input:
            if x in ini and (x.startswith('onnx::')): by[n.name]=x
    for i in range(7):
        N[f'c.{i}.weight']=(f'model.encoder_frontend.feature_extractor.layers.{i}.conv.weight',0);N[f'c.{i}.bias']=(f'model.encoder_frontend.feature_extractor.layers.{i}.conv.bias',0)
        for a,b in (('weight','Mul'),('bias','Add_1')): N[f'cn.{i}.{a}']=(by[f'/model/feature_extractor/layers/layers.{i}/layer_norm/{b}'],0)
    p='model.encoder_frontend.';N|={'pn.weight':(p+'post_extract_layer_norm.weight',0),'pn.bias':(p+'post_extract_layer_norm.bias',0),'pj.bias':(p+'model_dim_proj.bias',0),'pc.bias':(p+'pos_encoder.conv.bias',0)}
    for k,v in by.items():
        if 'model_dim_proj' in k: N['pj.weight']=(v,1)
        if 'pos_encoder' in k: N['pc.weight']=(v,0)
        if k=='/model/final_proj/MatMul': N['hd.weight']=(v,1)
    for i in range(24):
        q=f'model.encoder.layers.{i}.';r=f'/model/encoder/layers.{i}/'
        for a,b in (('a.q','self_attn.q_proj'),('a.k','self_attn.k_proj'),('a.v','self_attn.v_proj'),('a.o','self_attn.output_proj'),('i','ffn.inner_proj'),('p','ffn.output_proj')):
            N[f'L.{i}.{a}.bias']=(q+b+'.bias',0);N[f'L.{i}.{a}.weight']=(by[r+b.replace('.','/')+'/MatMul'],1)
        for a,b in (('n1','self_attn_layer_norm'),('n2','ffn_layer_norm')):
            for c in ('weight','bias'): N[f'L.{i}.{a}.{c}']=(q+b+'.'+c,0)
    N|={'ln.weight':('model.encoder.layer_norm.weight',0),'ln.bias':('model.encoder.layer_norm.bias',0),'hd.bias':('model.final_proj.bias',0)}
    return N
if __name__=='__main__':
    import onnx;from onnx import numpy_helper as H
    m=onnx.load('full.onnx');I={i.name:i for i in m.graph.initializer};N=names();cs={n.output[0]:n for n in m.graph.node if n.op_type=='Constant'}
    print([k for k in ('pc.weight','pj.weight') if k not in N])
    if 'pc.weight' not in N:
        n=[n for n in m.graph.node if n.op_type=='Conv' and 'pos' in n.name][0];print(n)
    sd={k:torch.tensor(H.to_array(I[v]).T.copy() if t else H.to_array(I[v]).copy()) for k,(v,t) in N.items()};w=W(9812);print(w.load_state_dict(sd,strict=False));torch.save(sd,'base.pt')
    import soundfile as sf;x=sf.read('../v2/wav/pt_Shoftim-5.wav',dtype='float32',stop=16000*12)[0];x=(x-x.mean())/x.std();np.save('x.npy',x)
    with torch.no_grad(): l,h=w(torch.tensor(x)[None])
    np.save('l.npy',l.numpy()[0])
