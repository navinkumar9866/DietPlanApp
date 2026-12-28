import { AutoModelForCausalLM, AutoTokenizer, env, type PreTrainedModel, type PreTrainedTokenizer, type Tensor } from '@huggingface/transformers';
import ortMjs from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url';

// The model is served with the app itself, so nothing is fetched from or sent to another service.
export type LlmReply = { progress?: number; text?: string; error?: string };
let ready: Promise<[PreTrainedTokenizer, PreTrainedModel]> | undefined;

self.onmessage = async (e: MessageEvent<{ text: string; base: string; model: string }>) => {
  const reply = (r: LlmReply) => self.postMessage(r);
  try {
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = e.data.base;
    env.backends.onnx.wasm!.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };
    ready ??= Promise.all([
      AutoTokenizer.from_pretrained(e.data.model),
      AutoModelForCausalLM.from_pretrained(e.data.model, {
        dtype: 'q4', device: 'wasm',
        progress_callback: (p: { status: string; file?: string; progress?: number }) => { if (p.status === 'progress' && p.file?.endsWith('.onnx')) reply({ progress: p.progress }); },
      }),
    ]);
    const [tokenizer, model] = await ready;
    // Exactly the format used in training. One line, no line breaks from the user.
    const prompt = `request: ${e.data.text.replace(/\s+/g, ' ').trim().slice(0, 600)}\nrules:`;
    const inputs = tokenizer(prompt, { add_special_tokens: false }) as { input_ids: Tensor };
    const out = (await model.generate({ ...inputs, max_new_tokens: 70, do_sample: false } as never)) as Tensor;
    const answer = out.slice(null, [inputs.input_ids.dims[1], out.dims[1]]);
    reply({ text: tokenizer.batch_decode(answer, { skip_special_tokens: true })[0].split('\n')[0].trim() });
  } catch (err) {
    console.error(err);
    ready = undefined;
    reply({ error: 'The AI model could not run in this browser. The rules below were read by simple keyword matching instead.' });
  }
};
