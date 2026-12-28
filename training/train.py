"""Fine-tune SmolLM2-135M to turn a food request into planner rules. A plain PyTorch loop, no trainer library.

Usage: python train.py BASE_DIR train.jsonl OUT_DIR --minutes 40 [--freeze 15]
The learning rate follows the clock, so a run always finishes its schedule on any machine.
"""
import argparse, json, math, random, time
import torch
import torch.nn.functional as F
from transformers import AutoModelForCausalLM, AutoTokenizer

p = argparse.ArgumentParser()
p.add_argument("base"); p.add_argument("data"); p.add_argument("out")
p.add_argument("--minutes", type=float, default=40); p.add_argument("--batch", type=int, default=16)
p.add_argument("--freeze", type=int, default=0, help="keep the embeddings and this many bottom layers as they are, which makes each step faster"); p.add_argument("--lr", type=float, default=2e-4)
a = p.parse_args()
random.seed(0); torch.manual_seed(0)
dev = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
tok = AutoTokenizer.from_pretrained(a.base)
model = AutoModelForCausalLM.from_pretrained(a.base, dtype=torch.float32).to(dev).train()
EOS = tok.eos_token_id
if a.freeze:
    for m in [model.model.embed_tokens, *model.model.layers[:a.freeze]]:
        m.requires_grad_(False)
params = [q for q in model.parameters() if q.requires_grad]
print(f"training {sum(q.numel() for q in params) / 1e6:.0f}M parameters on {dev}", flush=True)

rows = []
for line in open(a.data):
    r = json.loads(line)
    x = tok(f"request: {r['t']}\nrules:", add_special_tokens=False)["input_ids"]
    y = tok(f" {r['y']}", add_special_tokens=False)["input_ids"] + [EOS]
    rows.append((x, y))

def batches():
    while True:
        random.shuffle(rows)
        # group by length so little time is spent on padding
        chunk = a.batch * 50
        for i in range(0, len(rows) - chunk + 1, chunk):
            part = sorted(rows[i:i + chunk], key=lambda r: len(r[0]) + len(r[1]))
            groups = [part[j:j + a.batch] for j in range(0, chunk, a.batch)]
            random.shuffle(groups)
            yield from groups

def collate(g):
    n = math.ceil(max(len(x) + len(y) for x, y in g) / 16) * 16
    ids = torch.full((len(g), n), EOS); lab = torch.full((len(g), n), -100); att = torch.zeros(len(g), n, dtype=torch.long)
    for i, (x, y) in enumerate(g):
        s = x + y
        ids[i, :len(s)] = torch.tensor(s); att[i, :len(s)] = 1
        lab[i, len(x):len(s)] = torch.tensor(y)  # learn only from the answer
    return ids.to(dev), att.to(dev), lab.to(dev)

opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.01)
t0, total = time.time(), a.minutes * 60
for step, g in enumerate(batches(), 1):
    done = (time.time() - t0) / total
    if done >= 1:
        break
    for group in opt.param_groups:
        group["lr"] = a.lr * min(1, step / 50) * (0.05 + 0.95 * 0.5 * (1 + math.cos(math.pi * done)))
    ids, att, lab = collate(g)
    logits = model(input_ids=ids, attention_mask=att).logits
    loss = F.cross_entropy(logits[:, :-1].reshape(-1, logits.size(-1)), lab[:, 1:].reshape(-1), ignore_index=-100)
    loss.backward()
    torch.nn.utils.clip_grad_norm_(params, 1.0)
    opt.step(); opt.zero_grad(set_to_none=True)
    if step % 25 == 0:
        print(f"step {step} loss {loss.item():.4f} {(time.time() - t0) / step:.2f}s/step {done:.0%}", flush=True)
model.save_pretrained(a.out); tok.save_pretrained(a.out)
