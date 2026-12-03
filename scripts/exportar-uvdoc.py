"""Gera src/modelos/uvdoc-q8.onnx: a UVDoc (github.com/tanguymagne/UVDoc, MIT) exportada para ONNX só com a saída
2D (a grade) e os pesos das convoluções em 8 bits por canal (DequantizeLinear). Precisa de torch, onnx, onnxruntime
e do repositório clonado em /tmp/repos/UVDoc (com utils.py carregando em CPU: torch.load(..., map_location="cpu")).
Uso: python3 scripts/exportar-uvdoc.py && cp /tmp/uvdoc-q8.onnx src/modelos/"""
import sys, time, torch, numpy as np
sys.path.insert(0, '/tmp/repos/UVDoc')
from utils import load_model, IMG_SIZE
m = load_model('/tmp/repos/UVDoc/model/best_model.pkl'); m.eval()
x = torch.rand(1, 3, IMG_SIZE[1], IMG_SIZE[0])
with torch.no_grad():
    t = time.time(); y = m(x); print('torch ms', (time.time() - t) * 1000, [tuple(a.shape) for a in y])
    print('params', sum(p.numel() for p in m.parameters()))
class Só2D(torch.nn.Module):
    def __init__(s, m): super().__init__(); s.m = m
    def forward(s, x): return s.m(x)[0]
torch.onnx.export(Só2D(m), x, '/tmp/uvdoc.onnx', input_names=['imagem'], output_names=['grade'], opset_version=17, dynamo=False)
import onnx; g = onnx.load('/tmp/uvdoc.onnx'); print('ops', sorted({n.op_type for n in g.graph.node}))
import onnxruntime as ort
s = ort.InferenceSession('/tmp/uvdoc.onnx'); t = time.time(); o = s.run(None, {'imagem': x.numpy()})[0]; print('ort ms', (time.time() - t) * 1000, o.shape, np.abs(o - y[0].numpy()).max())
import onnx, numpy as np
from onnx import numpy_helper, helper, TensorProto
m = onnx.load('/tmp/uvdoc.onnx'); g = m.graph
inits = {i.name: i for i in g.initializer}
pesos_conv = set()
for n in g.node:
    if n.op_type == 'Conv' and len(n.input) > 1 and n.input[1] in inits: pesos_conv.add(n.input[1])
novos, remover = [], []
for nome in pesos_conv:
    w = numpy_helper.to_array(inits[nome]).astype(np.float32)
    mx = np.abs(w.reshape(w.shape[0], -1)).max(1); mx[mx == 0] = 1e-12
    s = (mx / 127).astype(np.float32); q = np.clip(np.round(w / s.reshape(-1, *[1] * (w.ndim - 1))), -127, 127).astype(np.int8)
    remover.append(inits[nome])
    g.initializer.extend([numpy_helper.from_array(q, nome + '_q'), numpy_helper.from_array(s, nome + '_s'), numpy_helper.from_array(np.zeros(len(s), np.int8), nome + '_z')])
    novos.append(helper.make_node('DequantizeLinear', [nome + '_q', nome + '_s', nome + '_z'], [nome], axis=0, name=nome + '_dq'))
for r in remover: g.initializer.remove(r)
for i, nd in enumerate(novos): g.node.insert(i, nd)
onnx.checker.check_model(m)
onnx.save(m, '/tmp/uvdoc-q8.onnx')
import os; print(os.path.getsize('/tmp/uvdoc-q8.onnx') / 1e6, 'MB', len(pesos_conv), 'convs')
import onnxruntime as ort
x = np.random.rand(1, 3, 712, 488).astype(np.float32)
a = ort.InferenceSession('/tmp/uvdoc.onnx').run(None, {'imagem': x})[0]; b = ort.InferenceSession('/tmp/uvdoc-q8.onnx').run(None, {'imagem': x})[0]
print('dif máx', np.abs(a - b).max())
