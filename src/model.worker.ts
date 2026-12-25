import { env, pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
import runtimeUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

// Load everything from this app, never from the internet.
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.useBrowserCache = false;
env.useWasmCache = false;
const wasm = env.backends.onnx.wasm!;
wasm.numThreads = 1;
wasm.wasmPaths = {
  mjs: new URL(runtimeUrl, self.location.origin).href,
  wasm: new URL(wasmUrl, self.location.origin).href,
};

let model: Promise<FeatureExtractionPipeline> | undefined;

self.onmessage = async (event: MessageEvent<{ id: number; text: string }>) => {
  const { id, text } = event.data;
  try {
    // The first message loads the model. Later ones reuse it.
    model ??= pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { dtype: 'q8', device: 'wasm' });
    const read = await model;
    const result = await read(text, { pooling: 'mean', normalize: true });
    self.postMessage({ id, vec: Float32Array.from(result.data as Float32Array) });
  } catch (e) {
    model = undefined;
    self.postMessage({ id, error: String(e) });
  }
};