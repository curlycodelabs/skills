import { execFile } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { parseArgs, promisify } from 'node:util';

import { CLI_COMMAND, fail, tryRequest } from './api.js';
import {
  type Canvas,
  type FrameLayout,
  type StoredFrame,
  framePaths,
  readWorkspace,
  requireDir,
} from './workspace.js';

const run = promisify(execFile);

// A project made before the server sent the canvas is a phone project.
const PHONE_CANVAS: Canvas = { width: 600, height: 1300 };
const TABLET_MIN_ASPECT = 0.62;
const WING = 200;
const CHECK_TIMEOUT_MS = 60_000;
const BEZEL = 12;

interface DeviceShape {
  shellRadius: number;
  screenRadius: number;
}

const PHONE_SHAPE: DeviceShape = { shellRadius: 60, screenRadius: 48 };
const TABLET_SHAPE: DeviceShape = { shellRadius: 34, screenRadius: 22 };

function deviceShape({ width, height }: Canvas): DeviceShape {
  return width / height >= TABLET_MIN_ASPECT ? TABLET_SHAPE : PHONE_SHAPE;
}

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
function nestLayer(
  svg: string,
  prefix: string,
  left: number,
  width: number,
  height: number,
): string {
  const body = svg
    .replace(/<\?xml[^>]*\?>|<!DOCTYPE[^>]*>/g, '')
    .replace(/\bid="([^"]+)"/g, `id="${prefix}$1"`)
    .replace(/url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/g, `url(#${prefix}$1)`)
    .replace(/href="#([^"]+)"/g, `href="#${prefix}$1"`);

  return body.replace(/<svg\b([^>]*)>/, (_tag, attributes: string) => {
    const kept = attributes.replace(/\s(?:width|height|x|y|viewBox)="[^"]*"/g, '');

    return `<svg${kept} x="${left}" y="0" width="${width}" height="${height}" viewBox="${left} 0 ${width} ${height}">`;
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

function drawPhone(
  { phone }: FrameLayout,
  shape: DeviceShape,
  offset: number,
  screenshot?: string,
): string {
  if (!phone) {
    return '';
  }

  const x = phone.left + offset;
  const width = phone.right - phone.left;
  const height = phone.bottom - phone.top;
  const shell = `<rect x="${x}" y="${phone.top}" width="${width}" height="${height}" rx="${shape.shellRadius}" fill="#18181B"/>`;

  if (!screenshot) {
    return shell;
  }

  const clip = `phone-screen-${offset + WING}`;
  const screen = `x="${x + BEZEL}" y="${phone.top + BEZEL}" width="${width - BEZEL * 2}" height="${height - BEZEL * 2}"`;

  return `${shell}<clipPath id="${clip}"><rect ${screen} rx="${shape.screenRadius}"/></clipPath><image ${screen} href="${screenshot}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clip})"/>`;
}

function textAnchor({ text }: FrameLayout, canvas: Canvas): { x: number; anchor: string } {
  if (text?.align === 'left') {
    return { x: text.left, anchor: 'start' };
  }

  if (text?.align === 'right') {
    return { x: text.right, anchor: 'end' };
  }

  return { x: text ? (text.left + text.right) / 2 : canvas.width / 2, anchor: 'middle' };
}

function drawText(layout: FrameLayout, canvas: Canvas): string {
  const { textBand, headline, subhead, textColor } = layout;
  const height = textBand.bottom - textBand.top;

  if (height <= 0) {
    return '';
  }

  const middle = textBand.top + height / 2;
  const { x, anchor } = textAnchor(layout, canvas);
  const band = `<rect x="2" y="${textBand.top}" width="${canvas.width - 4}" height="${height}" fill="none" stroke="#EF4444" stroke-width="2" stroke-dasharray="10 8"/>`;
  const title = `<text x="${x}" y="${middle}" text-anchor="${anchor}" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="56" fill="${textColor}">${escapeXml(headline)}</text>`;
  const line = subhead
    ? `<text x="${x}" y="${middle + 52}" text-anchor="${anchor}" font-family="Helvetica, Arial, sans-serif" font-size="30" fill="${textColor}">${escapeXml(subhead)}</text>`
    : '';

  return `${band}${title}${line}`;
}

// The callout is a crop of the screenshot, enlarged and laid over the phone: the image is scaled so that the crop fills the box.
function drawCallout({ callout }: FrameLayout, screenshot?: string): string {
  if (!callout) {
    return '';
  }

  const { left, top, right, bottom, crop } = callout;
  const width = right - left;
  const height = bottom - top;
  const box = `x="${left}" y="${top}" width="${width}" height="${height}" rx="24"`;
  const shadow = `<rect x="${left}" y="${top + 10}" width="${width}" height="${height}" rx="24" fill="#000000" opacity="0.18"/>`;
  const outline = `<rect ${box} fill="none" stroke="#3B82F6" stroke-width="3" stroke-dasharray="10 8"/>`;

  if (!screenshot || crop.width <= 0 || crop.height <= 0) {
    return `${shadow}<rect ${box} fill="#FFFFFF"/>${outline}`;
  }

  const imageWidth = width / crop.width;
  const imageHeight = height / crop.height;
  const image = `<image x="${left - crop.x * imageWidth}" y="${top - crop.y * imageHeight}" width="${imageWidth}" height="${imageHeight}" href="${screenshot}" preserveAspectRatio="none" clip-path="url(#callout-clip)"/>`;

  return `${shadow}<clipPath id="callout-clip"><rect ${box}/></clipPath><rect ${box} fill="#FFFFFF"/>${image}${outline}`;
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
  const canvas = layout.canvas ?? PHONE_CANVAS;
  const shape = deviceShape(canvas);
  const left = side ? -WING : 0;
  const width = side ? canvas.width + WING * 2 : canvas.width;
  const before = frames[frameIndex - 1];
  const after = frames[frameIndex + 1];

  const neighbors = side
    ? [
        `<rect x="${-WING}" y="0" width="${WING}" height="${canvas.height}" fill="#E4E4E7"/>`,
        `<rect x="${canvas.width}" y="0" width="${WING}" height="${canvas.height}" fill="#E4E4E7"/>`,
      ]
    : [];

  const neighborPhones = side
    ? [
        before ? drawPhone(before, shape, -canvas.width) : '',
        after ? drawPhone(after, shape, canvas.width) : '',
      ]
    : [];

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} 0 ${width} ${canvas.height}" width="${width}" height="${canvas.height}">`,
    ...neighbors,
    nestLayer(back, 'back-', 0, canvas.width, canvas.height),
    side ? nestLayer(side, 'side-', -WING, canvas.width + WING * 2, canvas.height) : '',
    drawPhone(layout, shape, 0, screenshot),
    ...neighborPhones,
    drawCallout(layout, screenshot),
    drawText(layout, canvas),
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

interface DrawingCheck {
  isAccepted: boolean;
  reason: string;
}

async function describeCheck(
  projectId: string,
  frameIndex: number,
  back: string,
  side: string | undefined,
): Promise<string> {
  const response = await tryRequest<DrawingCheck>(
    `/api/v1/projects/${projectId}/frames/${frameIndex}/check`,
    { method: 'POST', body: JSON.stringify({ back, side }) },
    CHECK_TIMEOUT_MS,
  );

  if (response?.status === 200 && response.body.isAccepted) {
    return 'StoreScreenshot checked this drawing and accepts it as it is. Nothing was sent.';
  }

  if (response?.status === 200) {
    return `WARNING: StoreScreenshot would refuse this drawing: ${response.body.reason ?? 'no details'}\nFix it before you send the frame. This check used no attempt.`;
  }

  const reason = response ? ` (${response.status}): ${response.body.error ?? 'no details'}` : '.';

  return `StoreScreenshot could not check this drawing${reason} The frame command checks it when you send it.`;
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
  const check = describeCheck(workspace.projectId, frameIndex, back, side);

  await writeFile(
    paths.previewSvg,
    compose({ layout, frames, frameIndex, back, side, screenshot }),
  );

  if (!(await render(paths.previewSvg, paths.preview))) {
    console.log(
      `No SVG renderer was found (rsvg-convert, sips, magick, or inkscape). The preview is composed at ${paths.previewSvg}: render it with a tool you have, or open it in a browser.`,
    );
    console.log(await check);
    return;
  }

  await rm(paths.previewSvg, { force: true });

  console.log(`Preview of frame ${frameIndex}: ${paths.preview}`);
  console.log(
    `Open it and look at it before you send the frame. It shows your layers under the device with its screenshot, and the headline band as a dashed red outline, which the final frame does not have. The text is set in a stand-in font, and the subhead may sit on a colored tag in the final frame, so only the alignment and the band are exact.${layout.callout ? ' The dashed blue box is the callout, a piece of the screenshot enlarged over the device: it hides what you draw under it.' : ''} On a frame with a SIDE layer, the gray wings are the neighbor frames with their devices.`,
  );
  console.log(await check);
}
