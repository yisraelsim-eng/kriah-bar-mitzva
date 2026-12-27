import onnx,numpy as np,glob,sys
from onnx import numpy_helper as H,helper as h,TensorProto as TP
from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer
src=glob.glob('modelf/*/model.onnx')[0]; m=onnx.load(src); g=m.graph
names=[l.rstrip('\n').rsplit(' ',1)[0] for l in open(glob.glob('model/*/tokens.txt')[0],encoding='utf8')]
keep=[0]+[i for i,t in enumerate(names) if (len(t)==1 and 'א'<=t<='ת') or t in(' ','')]
# שאר הסימנים נאספים ל"אחר": משאירים גם 200 סימנים לטיניים/ערביים נפוצים? לא - מנרמלים רק מול עברית
out=g.output[0].name; init={i.name:i for i in g.initializer}
head=[n for n in g.node if n.op_type=='MatMul' and any(x in init and list(init[x].dims)[-1]==len(names) for x in n.input)]
print('head',[(n.name,n.input,n.output) for n in head]);w=[x for x in head[0].input if x in init][0]
A=H.to_array(init[w])[:,keep].copy(); init[w].CopyFrom(H.from_array(A,w))
for i in g.initializer:
    if list(i.dims)==[len(names)]: print('bias',i.name); i.CopyFrom(H.from_array(H.to_array(i)[keep].copy(),i.name))
for n in g.node:
    if n.op_type=='Constant': 
        a=n.attribute[0]
        if a.name=='value' and list(a.t.dims)==[len(names)]: print('constbias')
g.output[0].type.tensor_type.shape.dim[2].dim_value=len(keep)
hid=[x for x in head[0].input if x!=w][0]; print('hidden',hid); g.output.append(h.make_tensor_value_info(hid,TP.FLOAT,None))
q=MatMulNBitsQuantizer(m,bits=int(sys.argv[1]),block_size=int(sys.argv[2]),is_symmetric=True,accuracy_level=4,nodes_to_exclude=[head[0].name]); q.process(); m=q.model.model; g=m.graph
# קבועים גדולים שנותרו: float16 + Cast
new=[]
for i in list(g.initializer):
    if i.data_type==TP.FLOAT and np.prod(i.dims)>4096:
        a=H.to_array(i).astype('f2');nm=i.name;g.initializer.remove(i);g.initializer.append(H.from_array(a,nm+'_f16'));new.append(h.make_node('Cast',[nm+'_f16'],[nm],to=TP.FLOAT))
for k,n in enumerate(new): g.node.insert(k,n)
onnx.save(m,sys.argv[3]); np.save('keep',keep); print([names[k] for k in keep]); import os; print(os.path.getsize(sys.argv[3])/1e6)
