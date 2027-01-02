// Browser-only: draw the chosen part of a picture at 300 x 360 and make it a JPEG.
import { PHOTO_HEIGHT, PHOTO_MAX_BYTES, PHOTO_WIDTH, type Crop } from "./photo";

/**
 * Load a picture the person picked. Browsers apply the camera's rotation (EXIF) themselves.
 * Its src stays usable (the editor shows it) until releaseImage.
 */
export function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("not an image"));
    };
    img.src = url;
  });
}

export function releaseImage(img: HTMLImageElement) {
  if (img.src.startsWith("blob:")) URL.revokeObjectURL(img.src);
}

export async function cropToJpeg(img: HTMLImageElement, crop: Crop): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_WIDTH;
  canvas.height = PHOTO_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#fff"; // a transparent PNG gets a white background, not black
  ctx.fillRect(0, 0, PHOTO_WIDTH, PHOTO_HEIGHT);
  ctx.imageSmoothingQuality = "high";
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  ctx.drawImage(img, crop.x * W, crop.y * H, crop.w * W, crop.h * H, 0, 0, PHOTO_WIDTH, PHOTO_HEIGHT);
  // Lower the quality until it fits; at this size it nearly always fits first time.
  for (const q of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= PHOTO_MAX_BYTES) return blob;
  }
  throw new Error("too big");
}

/** A photo cut to the card's place for it: as wide as it is, from the top, the way the card shows it. */
export async function photoForFile(blob: Blob, ratio: number): Promise<Uint8Array> {
  const img = await loadImage(blob);
  try {
    const w = Math.min(img.naturalWidth, img.naturalHeight * ratio);
    const h = w / ratio;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w);
    canvas.height = Math.round(h);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(img, (img.naturalWidth - w) / 2, 0, w, h, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.95));
    if (!out) throw new Error("no picture");
    return new Uint8Array(await out.arrayBuffer());
  } finally {
    releaseImage(img);
  }
}
