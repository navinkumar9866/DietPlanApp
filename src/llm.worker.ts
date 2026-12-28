import { env, pipeline, type TextGenerationPipeline } from '@huggingface/transformers';
import ortMjs from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url';
import ortWasm from '../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url';

// The model is served with the app itself, so nothing is fetched from or sent to another service.
export type LlmReply = { progress?: number; text?: string; error?: string };
let pipe: Promise<TextGenerationPipeline> | undefined;

self.onmessage = async (e: MessageEvent<{ text: string; base: string }>) => {
  const reply = (r: LlmReply) => self.postMessage(r);
  try {
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = e.data.base;
    env.backends.onnx.wasm!.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href };
    pipe ??= pipeline('text-generation', 'model', {
      dtype: 'q4', device: 'wasm',
      progress_callback: (p: { status: string; file?: string; progress?: number }) => { if (p.status === 'progress' && p.file?.endsWith('.onnx')) reply({ progress: p.progress }); },
    }) as Promise<TextGenerationPipeline>;
    const run = await pipe;
    // Exactly the format used in training. One line, no line breaks from the user.
    const prompt = `request: ${e.data.text.replace(/\s+/g, ' ').trim().slice(0, 600)}\nrules:`;
    const out = (await run(prompt, { max_new_tokens: 70, do_sample: false, return_full_text: false, add_special_tokens: false } as never)) as { generated_text: string }[];
    reply({ text: out[0].generated_text.split('\n')[0].trim() });
  } catch (err) {
    console.error(err);
    pipe = undefined;
    reply({ error: 'The AI model could not run in this browser. The rules below were read by simple keyword matching instead.' });
  }
};
