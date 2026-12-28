"""Write the model's answers for a test file. Usage: python predict.py MODEL_DIR test.jsonl out.jsonl [--onnx | --fewshot]"""
import json, sys, time
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

path, test, out = sys.argv[1:4]
tok = AutoTokenizer.from_pretrained(path)
if "--onnx" in sys.argv:
    from optimum.onnxruntime import ORTModelForCausalLM
    model = ORTModelForCausalLM.from_pretrained(path, subfolder="onnx", file_name="model_q4.onnx", config=path)
else:
    model = AutoModelForCausalLM.from_pretrained(path, dtype=torch.float32).eval()
# The untuned model is shown worked examples, so the comparison is a fair one.
SHOTS = [("I'm vegan, 1900 kcal a day and no soya", "diet=vegan; kcal=1900; avoid=soy"), ("gujarati food, 60 g protein, 200 rs a day", "protein=60; budget=200; region=west"),
         ("veg with eggs, trying to lose weight, 20 min cooking", "diet=eggetarian; goal=lose; time=20"), ("non veg, high protein, allergic to peanuts and milk", "diet=any; protein=high; avoid=peanut,dairy"),
         ("suggest some food", "none"), ("jain, 1500 rupees a week", "diet=jain; budget=1500/week")]
head = "".join(f"request: {t}\nrules: {y}\n\n" for t, y in SHOTS) if "--fewshot" in sys.argv else ""
t0 = time.time()
with open(out, "w") as f:
    rows = [json.loads(l) for l in open(test)]
    for r in rows:
        x = tok(f"{head}request: {r['t']}\nrules:", return_tensors="pt", add_special_tokens=False)
        x.pop("token_type_ids", None)
        with torch.no_grad():
            y = model.generate(**x, max_new_tokens=70, do_sample=False, pad_token_id=tok.eos_token_id, eos_token_id=tok.eos_token_id)
        text = tok.decode(y[0, x["input_ids"].shape[1]:], skip_special_tokens=True).split("\n")[0].strip()
        f.write(json.dumps({"t": r["t"], "p": text}, ensure_ascii=False) + "\n")
print(f"{len(rows)} answers, {(time.time() - t0) / len(rows):.2f}s each")
