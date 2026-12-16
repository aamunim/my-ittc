// Student photos: one small JPEG per student in the private 'student-photos' bucket, at
// '<student id>/<random uuid>.jpg' (see the student_photos migration). The browser crops and
// shrinks the picture before it is sent, so the server only checks and stores it.

export const PHOTO_BUCKET = "student-photos";
export const PHOTO_WIDTH = 300;
export const PHOTO_HEIGHT = 360;
/** The bucket refuses anything bigger; a 300 x 360 JPEG is normally 20-40 KB. */
export const PHOTO_MAX_BYTES = 200 * 1024;
/** Signed links last an hour: long enough for a page, short enough not to be worth sharing. */
export const PHOTO_LINK_SECONDS = 3600;

/** A JPEG starts with FF D8 FF, whatever the file claims to be. */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** 'ITTC-27-0001.jpg' → 'ITTC-27-0001'; any folder part is dropped. */
export function codeFromFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return (dot > 0 ? base.slice(0, dot) : base).trim();
}

/** The part of an image to keep: a 5:6 box, as fractions of the image's width and height. */
export type Crop = { x: number; y: number; w: number; h: number };

/**
 * The 5:6 box in the middle of an image of the given size, as big as fits, shrunk by `zoom`
 * (1 = as big as fits, 2 = half the size) and moved by `dx`, `dy` (-1 to 1 of the room left).
 */
export function cropBox(width: number, height: number, zoom = 1, dx = 0, dy = 0): Crop {
  const ratio = PHOTO_WIDTH / PHOTO_HEIGHT;
  let w = width;
  let h = width / ratio;
  if (h > height) {
    h = height;
    w = height * ratio;
  }
  const z = Math.min(4, Math.max(1, zoom));
  w /= z;
  h /= z;
  const clamp = (v: number) => Math.min(1, Math.max(-1, v));
  const x = (width - w) / 2 + (clamp(dx) * (width - w)) / 2;
  const y = (height - h) / 2 + (clamp(dy) * (height - h)) / 2;
  return { x: x / width, y: y / height, w: w / width, h: h / height };
}

type Signer = {
  storage: {
    from(bucket: string): {
      createSignedUrls(
        paths: string[],
        expiresIn: number,
      ): Promise<{ data: { path: string | null; signedUrl: string | null }[] | null; error: unknown }>;
    };
  };
};

/** Signed links for the photos that exist, keyed by photo_path. Missing ones are left out. */
export async function photoLinks(supabase: Signer, paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  if (wanted.length === 0) return new Map();
  const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(wanted, PHOTO_LINK_SECONDS);
  return new Map((data ?? []).filter((d) => d.path && d.signedUrl).map((d) => [d.path as string, d.signedUrl as string]));
}
