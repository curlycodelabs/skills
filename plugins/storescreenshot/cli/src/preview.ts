import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parseArgs, promisify } from 'node:util';

import { CLI_COMMAND, fail } from './api.js';
import {
  type FrameLayout,
  type StoredFrame,
  framePaths,
  readWorkspace,
  requireDir,
} from './workspace.js';

const run = promisify(execFile);

const FRAME_WIDTH = 600;
const FRAME_HEIGHT = 1300;
const WING = 200;
const BEZEL = 12;

const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Two layers in one document must not share ids, so each layer gets its own prefix.
function nestLayer(svg: string, prefix: string, left: number, width: number): string {
  const body = svg
    .replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/g, '')
    .replace(/\bid="([^"]+)"/g, `id="${prefix}$1"`)
    .replace(/url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/g, `url(#${prefix}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`);

  return body.replace(/<svg\b([^>]*)>/, (_tag, attributes: string) => {
    const kept = attributes.replace(/\s(?:width|height|x|y|viewBox)="[^"]*"/g, '');

    return `<svg${kept} x="${left}" y="0" width="${width}" height="${FRAME_HEIGHT}" viewBox="${left} 0 ${width} ${FRAME_HEIGHT}">`;
  });
}

async function embedScreenshot(path: string | undefined): Promise<string | undefined> {
  const mime = path ? MIME_TYPES[extname(path).toLowerCase()] : undefined;

  if (!path || !mime) {
    return undefined;
  }

  try {
    return `data:${mime};base64,${(await readFile(path)).toString('base64')}`;
  } catch {
    return undefined;
  }
}

function drawPhone({ phone }: FrameLayout, offset: number, screenshot?: string): string {
  if (!phone) {
    return '';
  }

  const x = phone.left + offset;
  const width = phone.right - phone.left;
  const height = phone.bottom - phone.top;
  const shell = `<rect x="${x}" y="${phone.top}" width="${width}" height="${height}" rx="60" fill="#18181B"/>`;

  if (!screenshot) {
    return shell;
  }

  const clip = `phone-screen-${offset + WING}`;
  const screen = `x="${x + BEZEL}" y="${phone.top + BEZEL}" width="${width - BEZEL * 2}" height="${height - BEZEL * 2}"`;

  return `${shell}<clipPath id="${clip}"><rect ${screen} rx="48"/></clipPath><image ${screen} href="${screenshot}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>`;
}

function drawText({ textBand, headline, subhead, textColor }: FrameLayout): string {
  const height = textBand.bottom - textBand.top;

  if (height <= 0) {
    return '';
  }

  const middle = textBand.top + height / 2;
  const band = `<rect x="2" y="${textBand.top}" width="${FRAME_WIDTH - 4}" height="${height}" fill="none" stroke="#EF4444" stroke-width="2" stroke-dasharray="10 8"/>`;
  const title = `<text x="300" y="${middle}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="56" fill="${textColor}">${escapeXml(headline)}</text>`;
  const line = subhead
    ? `<text x="300" y="${middle + 52}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="${textColor}">${escapeXml(subhead)}</text>`
    : '';

  return `${band}${title}${line}`;
}

interface ComposeParams {
  layout: StoredFrame;
  frames: Record<string, StoredFrame>;
  frameIndex: number;
  back: string;
  side: string | undefined;
  screenshot: string | undefined;
}

function compose({
  layout,
  frames,
  frameIndex,
  back,
  side,
  screenshot,
}: ComposeParams): string {
  const left = side ? -WING : 0;
  const width = side ? FRAME_WIDTH + WING * 2 : FRAME_WIDTH;
  const before = frames[frameIndex - 1];
  const after = frames[frameIndex + 1];

  const neighbors = side
    ? [
        `<rect x="${-WING}" y="0" width="${WING}" height="${FRAME_HEIGHT}" fill="#E4E4E7"/>`,
        `<rect x="${FRAME_WIDTH}" y="0" width="${WING}" height="${FRAME_HEIGHT}" fill="#E4E4E7"/>`,
      ]
    : [];

  const neighborPhones = side
    ? [before ? drawPhone(before, -FRAME_WIDTH) : '', after ? drawPhone(after, FRAME_WIDTH) : '']
    : [];

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} 0 ${width} ${FRAME_HEIGHT}" width="${width}" height="${FRAME_HEIGHT}">`,
    ...neighbors,
    nestLayer(back, 'back-', 0, FRAME_WIDTH),
    side ? nestLayer(side, 'side-', -WING, FRAME_WIDTH + WING * 2) : '',
    drawPhone(layout, 0, screenshot),
    ...neighborPhones,
    drawText(layout),
    '</svg>',
  ].join('\n');
}

async function render(svgPath: string, pngPath: string): Promise<boolean> {
  const renderers: Array<[string, string[]]> = [
    ['rsvg-convert', ['-o', pngPath, svgPath]],
    ['sips', ['-s', 'format', 'png', svgPath, '--out', pngPath]],
    ['magick', [svgPath, pngPath]],
    ['inkscape', [svgPath, `--export-filename=${pngPath}`]],
  ];

  for (const [command, args] of renderers) {
    try {
      await run(command, args, { timeout: 60_000 });
      await readFile(pngPath);
      return true;
    } catch {
      // This renderer is missing or failed: try the next one.
    }
  }

  return false;
}

export async function preview(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { dir: { type: 'string' } },
  });

  const dir = requireDir(values.dir);
  const frameIndex = Number(positionals[0]);
  const workspace = await readWorkspace(dir);
  const frames = workspace.frames ?? {};
  const layout = frames[frameIndex];

  if (!layout) {
    fail(
      `No layout for frame ${positionals[0] ?? ''}. Run "${CLI_COMMAND} status --dir ${dir}" first, and pass the index of a frame, starting at 0.`,
    );
  }

  const paths = framePaths(dir, frameIndex);
  const back = (await readOptional(paths.back)) ?? (await readOptional(paths.currentBack));

  if (!back) {
    fail(`Nothing to preview for frame ${frameIndex}. Write the BACK layer to ${paths.back} first.`);
  }

  const side = (await readOptional(paths.side)) ?? (await readOptional(paths.currentSide));
  const screenshot = await embedScreenshot(workspace.screenshots[layout.screenshotIndex]);

  await writeFile(
    paths.previewSvg,
    compose({ layout, frames, frameIndex, back, side, screenshot }),
  );

  if (!(await render(paths.previewSvg, paths.preview))) {
    console.log(
      `No SVG renderer was found (rsvg-convert, sips, magick, or inkscape). The preview is composed at ${paths.previewSvg}: render it with a tool you have, or open it in a browser.`,
    );
    return;
  }

  console.log(`Preview of frame ${frameIndex}: ${paths.preview}`);
  console.log(
    'Open it and look at it before you send the frame. It shows your layers under the phone with its screenshot, and the headline band as a dashed red outline, which the final frame does not have. The text is set in a stand-in font, so only its place is exact. On a frame with a SIDE layer, the gray wings are the neighbor frames with their phones.',
  );
}
