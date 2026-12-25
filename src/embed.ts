// Saved with each thought, so we know which model produced its numbers.
export const MODEL = 'all-MiniLM-L6-v2-q8';

interface Waiting {
  resolve: (vec: Float32Array) => void;
  reject: (error: Error) => void;
}

const worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
const waiting = new Map<number, Waiting>();
let nextId = 0;

worker.onmessage = (event: MessageEvent<{ id: number; vec?: Float32Array; error?: string }>) => {
  const { id, vec, error } = event.data;
  const job = waiting.get(id);
  waiting.delete(id);
  if (vec) job?.resolve(vec);
  else job?.reject(new Error(error));
};

worker.onerror = (event) => {
  waiting.forEach((job) => job.reject(new Error(event.message)));
  waiting.clear();
};

// Turn a text into 384 numbers that describe its meaning.
export function embed(text: string): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, text });
  });
}