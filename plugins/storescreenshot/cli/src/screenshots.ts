import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

import { fail } from './api.js';

export interface Screenshot {
  base64: string;
  mimeType: string;
}

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

export async function toScreenshot(path: string): Promise<Screenshot> {
  const mimeType = MIME_TYPES[extname(path).toLowerCase()];

  if (!mimeType) {
    fail(`Unsupported file type: ${path}. Use PNG, JPEG or WebP.`);
  }

  const buffer = await readFile(path);

  return { base64: buffer.toString('base64'), mimeType };
}

interface DescriptionOptions {
  file: string | undefined;
  text: string | undefined;
}

export async function readDescription({ file, text }: DescriptionOptions): Promise<string> {
  const description = file ? await readFile(file, 'utf8') : text;

  if (!description?.trim()) {
    fail('Missing --description-file or --description.');
  }

  return description.trim();
}
