"""Convert the trained model to 4-bit ONNX for the browser. Usage: python export.py MODEL_DIR OUT_DIR"""
import shutil, sys
from pathlib import Path
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
from onnxruntime.quantization import matmul_nbits_quantizer as q
from optimum.exporters.onnx import main_export


def shrink_embeddings(model):
    """Store the word table as 8-bit rows, each with its own scale.

    onnxruntime can do this in 4 bits (GatherBlockQuantized), but its browser build has no such operator.
    Gather, Cast and Mul work everywhere.
    """
    g = model.graph
    inits = {i.name: i for i in g.initializer}
    node = next(n for n in g.node if n.op_type == "Gather" and n.input[0] in inits and len(inits[n.input[0]].dims) == 2 and "embed" in n.name)
    table = numpy_helper.to_array(inits[node.input[0]]).astype(np.float32)
    scale = np.maximum(np.abs(table).max(axis=1, keepdims=True) / 127, 1e-9)
    g.initializer.extend([numpy_helper.from_array(np.round(table / scale).astype(np.int8), "embed_q8"), numpy_helper.from_array(scale, "embed_scale")])
    ids, result, at = node.input[1], node.output[0], list(g.node).index(node)
    old = node.input[0]
    g.node.remove(node)
    for k, n in enumerate([helper.make_node("Gather", ["embed_q8", ids], ["embed_row"], name="embed_row"), helper.make_node("Gather", ["embed_scale", ids], ["embed_row_scale"], name="embed_row_scale"),
                           helper.make_node("Cast", ["embed_row"], ["embed_float"], to=TensorProto.FLOAT, name="embed_cast"), helper.make_node("Mul", ["embed_float", "embed_row_scale"], [result], name="embed_mul")]):
        g.node.insert(at + k, n)
    if not any(old in n.input for n in g.node):
        g.initializer.remove(next(i for i in g.initializer if i.name == old))


src, out = sys.argv[1], Path(sys.argv[2])
tmp = out / "tmp"
main_export(src, output=tmp, task="text-generation-with-past", do_validation=False)
cfg = q.DefaultWeightOnlyQuantConfig(block_size=32, is_symmetric=True, accuracy_level=4, quant_format=q.QuantFormat.QOperator,
                                     op_types_to_quantize=("MatMul",))
z = q.MatMulNBitsQuantizer(onnx.load(tmp / "model.onnx"), algo_config=cfg)
z.process()
shrink_embeddings(z.model.model)
(out / "onnx").mkdir(exist_ok=True)
onnx.save(z.model.model, out / "onnx" / "model_q4.onnx")
for f in ["config.json", "generation_config.json", "tokenizer.json", "tokenizer_config.json", "special_tokens_map.json"]:
    if (tmp / f).exists():
        shutil.copy(tmp / f, out / f)
shutil.rmtree(tmp)
print({f.name: f"{f.stat().st_size / 1e6:.1f} MB" for f in out.rglob("*") if f.is_file()})
