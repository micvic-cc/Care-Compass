import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const uiRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = path.join(uiRoot, "assets", "bear-src");
const outputDir = path.join(uiRoot, "public", "bear");
const manifestPath = path.join(uiRoot, "src", "components", "bear", "bear-manifest.json");

const frameSize = 512;
const whiteThreshold = 245;
const targetHeightShare = 0.92;
const baselineShare = 0.04;
const outputQuality = 80;
const white = { r: 255, g: 255, b: 255, alpha: 1 };

const animationTimings = {
  idle: { frameSeconds: 0.9, loop: true },
  map: { frameSeconds: 0.65, loop: true },
  clipboard: { frameSeconds: 0.8, loop: false },
};

const framePattern = /^([a-z]+)-(\d+)\.webp$/;

const portraitSizes = [128, 256];
const helpersWidth = 640;

function sourcePath(name) {
  return path.join(sourceDir, `${name}.webp`);
}

/**
 * Find the frames of each animation by file name, so a new frame needs
 * only a new source file. Frames sort by their number, not as text, so
 * frame 10 comes after frame 9.
 */
async function findAnimationFrames() {
  const framesByAnimation = new Map();
  for (const file of await readdir(sourceDir)) {
    const match = file.match(framePattern);
    if (!match || !(match[1] in animationTimings)) {
      continue;
    }
    const [, animation, frameNumber] = match;
    const frames = framesByAnimation.get(animation) ?? [];
    frames.push({ name: `${animation}-${frameNumber}`, frameNumber: Number(frameNumber) });
    framesByAnimation.set(animation, frames);
  }
  for (const animation of Object.keys(animationTimings)) {
    if (!framesByAnimation.has(animation)) {
      throw new Error(`No frames found for ${animation}`);
    }
  }
  return Object.fromEntries(
    [...framesByAnimation].map(([animation, frames]) => [
      animation,
      frames.sort((a, b) => a.frameNumber - b.frameNumber).map((frame) => frame.name),
    ]),
  );
}

async function writeManifest(animations) {
  const manifest = Object.fromEntries(
    Object.entries(animations).map(([animation, frames]) => [
      animation,
      { frames: frames.length, ...animationTimings[animation] },
    ]),
  );
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

/**
 * Find the box that holds every pixel that is darker than the white
 * threshold on at least one channel.
 */
async function findContentBox(name) {
  const { data, info } = await sharp(sourcePath(name))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let left = info.width;
  let top = info.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const offset = (y * info.width + x) * info.channels;
      const isContent =
        data[offset] < whiteThreshold ||
        data[offset + 1] < whiteThreshold ||
        data[offset + 2] < whiteThreshold;
      if (isContent) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < 0) {
    throw new Error(`No content found in ${name}`);
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/**
 * Use one scale for all frames of an animation, so the tallest bear
 * fills the target height. Each bear is centered and stands on the same
 * baseline. This stops the bear from moving between frames.
 */
async function buildSpriteSheet(animationName, frameNames) {
  const boxes = await Promise.all(frameNames.map(findContentBox));
  const tallest = Math.max(...boxes.map((box) => box.height));
  const scale = (frameSize * targetHeightShare) / tallest;
  const baselineY = Math.round(frameSize * (1 - baselineShare));

  const frames = await Promise.all(
    frameNames.map(async (name, index) => {
      const box = boxes[index];
      const width = Math.max(1, Math.round(box.width * scale));
      const height = Math.max(1, Math.round(box.height * scale));
      const input = await sharp(sourcePath(name))
        .extract(box)
        .resize(width, height)
        .toBuffer();
      return {
        input,
        left: index * frameSize + Math.round((frameSize - width) / 2),
        top: baselineY - height,
      };
    }),
  );

  await sharp({
    create: {
      width: frameSize * frameNames.length,
      height: frameSize,
      channels: 4,
      background: white,
    },
  })
    .composite(frames)
    .flatten({ background: white })
    .webp({ quality: outputQuality })
    .toFile(path.join(outputDir, `${animationName}.webp`));
}

async function buildPortraits() {
  await Promise.all(
    portraitSizes.map((size) =>
      sharp(sourcePath("portrait"))
        .resize(size, size, { fit: "cover" })
        .webp({ quality: outputQuality })
        .toFile(path.join(outputDir, `portrait-${size}.webp`)),
    ),
  );
}

async function buildHelpers() {
  await sharp(sourcePath("helpers"))
    .resize({ width: helpersWidth })
    .webp({ quality: outputQuality })
    .toFile(path.join(outputDir, "helpers.webp"));
}

async function reportSizes() {
  const files = (await readdir(outputDir)).sort();
  let total = 0;
  for (const file of files) {
    const { size } = await stat(path.join(outputDir, file));
    total += size;
    console.log(`${file}\t${(size / 1024).toFixed(1)} KB`);
  }
  console.log(`total\t${(total / 1024).toFixed(1)} KB`);
}

await mkdir(outputDir, { recursive: true });
const animations = await findAnimationFrames();
await Promise.all([
  writeManifest(animations),
  ...Object.entries(animations).map(([name, frames]) => buildSpriteSheet(name, frames)),
  buildPortraits(),
  buildHelpers(),
]);
await reportSizes();
