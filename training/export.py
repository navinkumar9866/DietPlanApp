"""Convert the trained model to 4-bit ONNX for the browser. Usage: python export.py MODEL_DIR OUT_DIR"""
import shutil, sys
from pathlib import Path
import onnx
from onnxruntime.quantization import matmul_nbits_quantizer as q
from optimum.exporters.onnx import main_export

src, out = sys.argv[1], Path(sys.argv[2])
tmp = out / "tmp"
main_export(src, output=tmp, task="text-generation-with-past", do_validation=False)
cfg = q.DefaultWeightOnlyQuantConfig(block_size=32, is_symmetric=True, accuracy_level=4, quant_format=q.QuantFormat.QOperator,
                                     op_types_to_quantize=("MatMul", "Gather"), quant_axes=(("MatMul", 0), ("Gather", 1)))
z = q.MatMulNBitsQuantizer(onnx.load(tmp / "model.onnx"), algo_config=cfg)
z.process()
(out / "onnx").mkdir(exist_ok=True)
onnx.save(z.model.model, out / "onnx" / "model_q4.onnx")
for f in ["config.json", "generation_config.json", "tokenizer.json", "tokenizer_config.json", "special_tokens_map.json"]:
    if (tmp / f).exists():
        shutil.copy(tmp / f, out / f)
shutil.rmtree(tmp)
print({f.name: f"{f.stat().st_size / 1e6:.1f} MB" for f in out.rglob("*") if f.is_file()})
