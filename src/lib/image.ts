'use client';

/**
 * Browser-side preparation. Runs before anything is uploaded so that:
 *  - a 12 MP phone photo becomes a ~300 KB JPEG (Vercel caps bodies at 4.5 MB),
 *  - an obviously blurry shot is caught instantly, for free, before we spend
 *    an API call on it. The model still has the final say on legibility.
 */

const MAX_EDGE = 1800; // plenty for OCR; beyond this only file size grows
const JPEG_QUALITY = 0.86;
const MAX_PDF_BYTES = 3 * 1024 * 1024;

export type Prepared = {
  base64: string;
  mediaType: string;
  previewUrl: string;
  kind: 'image' | 'pdf';
  /** Variance of the Laplacian. Higher is sharper. null for PDFs. */
  sharpness: number | null;
  bytes: number;
};

export class PrepareError extends Error {}

export async function prepareFile(file: File): Promise<Prepared> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > MAX_PDF_BYTES) {
      throw new PrepareError('That PDF is over 3 MB. Export a smaller one, or photograph the receipt instead.');
    }
    const base64 = await fileToBase64(file);
    return {
      base64,
      mediaType: 'application/pdf',
      previewUrl: URL.createObjectURL(file),
      kind: 'pdf',
      sharpness: null,
      bytes: file.size,
    };
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PrepareError(
      `This browser cannot open "${file.name}". iPhone HEIC files often do this — set the camera to "Most Compatible", or share the photo as JPEG.`,
    );
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new PrepareError('Could not process the image in this browser.');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const sharpness = laplacianVariance(ctx, w, h);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
  );
  if (!blob) throw new PrepareError('Could not compress the image.');

  return {
    base64: await blobToBase64(blob),
    mediaType: 'image/jpeg',
    previewUrl: URL.createObjectURL(blob),
    kind: 'image',
    sharpness,
    bytes: blob.size,
  };
}

/**
 * Classic focus measure: convolve grayscale with a Laplacian kernel and take
 * the variance of the response. A sharp receipt has strong edges everywhere;
 * a blurred one has almost none.
 */
function laplacianVariance(ctx: CanvasRenderingContext2D, w: number, h: number): number {
  // Sample at a fixed working width so the number means the same thing
  // regardless of the source resolution.
  const targetW = 400;
  const step = Math.max(1, Math.floor(w / targetW));
  const sw = Math.floor(w / step);
  const sh = Math.floor(h / step);
  if (sw < 8 || sh < 8) return 0;

  const { data } = ctx.getImageData(0, 0, w, h);
  const gray = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const i = ((y * step * w) + x * step) * 4;
      gray[y * sw + x] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
  }

  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < sh - 1; y++) {
    for (let x = 1; x < sw - 1; x++) {
      const i = y * sw + x;
      const lap =
        4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - sw] - gray[i + sw];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/** Below this the picture is almost certainly out of focus. */
export const BLUR_FLOOR = 45;

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new PrepareError('Could not read the file.'));
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.readAsDataURL(blob);
  });
}

const fileToBase64 = blobToBase64;
