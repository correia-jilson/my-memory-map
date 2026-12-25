// Downloads the language model once, so the finished app never needs the internet.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const REPO = 'Xenova/all-MiniLM-L6-v2';
const REVISION = '751bff37182d3f1213fa05d7196b954e230abad9';
const DIR = join(import.meta.dirname, '..', 'public', 'models', REPO);
const FILES = {
  'config.json': null,
  'tokenizer.json': 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
  'tokenizer_config.json': null,
  'onnx/model_quantized.onnx': 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
};

for (const [file, sha] of Object.entries(FILES)) {
  const path = join(DIR, file);
  if (existsSync(path)) continue;
  console.log(`Downloading ${file}`);
  const res = await fetch(`https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`);
  if (!res.ok) throw new Error(`Could not download ${file}: HTTP ${res.status}`);
  const data = Buffer.from(await res.arrayBuffer());
  if (sha && createHash('sha256').update(data).digest('hex') !== sha) {
    throw new Error(`${file} does not match its expected checksum, so it was not saved.`);
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.part`, data);
  await rename(`${path}.part`, path);
}