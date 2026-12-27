# ckpt -> onnx 4 ביט. exp.py ckpt out.onnx
import onnx,numpy as np,sys,os,torch
from onnx import numpy_helper as H,helper as h,TensorProto as TP
from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer
from model import names
sd=torch.load(sys.argv[1]);m=onnx.load('full.onnx');g=m.graph;I={i.name:i for i in g.initializer}
for k,(n,t) in names().items():
    a=sd[k].float().numpy();a=a.T if t else a;I[n].CopyFrom(H.from_array(np.ascontiguousarray(a.astype('f4')),n))
g.output[0].type.tensor_type.shape.dim[2].dim_value=len(sd['hd.bias'])
hd=[n.name for n in g.node if n.name=='/model/final_proj/MatMul']
if '--full' in sys.argv: onnx.save(m,sys.argv[2]);sys.exit()
q=MatMulNBitsQuantizer(m,bits=4,block_size=32,is_symmetric=True,accuracy_level=4,nodes_to_exclude=hd);q.process();m=q.model.model;g=m.graph;new=[]
for i in list(g.initializer):
    if i.data_type==TP.FLOAT and np.prod(i.dims)>4096:
        a=H.to_array(i).astype('f2');nm=i.name;g.initializer.remove(i);g.initializer.append(H.from_array(a,nm+'_f16'));new.append(h.make_node('Cast',[nm+'_f16'],[nm],to=TP.FLOAT))
for k,n in enumerate(new): g.node.insert(k,n)
onnx.save(m,sys.argv[2]);print(os.path.getsize(sys.argv[2])/1e6)
