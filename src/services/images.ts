const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.88;

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image blob'));
    reader.readAsDataURL(blob);
  });
}

export async function blobToBase64(blob: Blob): Promise<{ base64: string; mimeType: string }> {
  const optimized = await optimizeImageForAi(blob);
  const dataUrl = await blobToDataUrl(optimized);
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return {
    base64,
    mimeType: optimized.type || blob.type || 'image/png',
  };
}

/**
 * Downscales very large photos before sending to Gemini to keep latency and token cost low.
 */
export async function optimizeImageForAi(blob: Blob): Promise<Blob> {
  if (typeof createImageBitmap === 'undefined') {
    return blob;
  }

  try {
    const bitmap = await createImageBitmap(blob);
    const { width, height } = bitmap;

    if (width <= MAX_DIMENSION && height <= MAX_DIMENSION && blob.size <= 1_800_000) {
      bitmap.close();
      return blob;
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return blob;
    }

    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    const outputType = blob.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const resized = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), outputType, JPEG_QUALITY),
    );
    return resized ?? blob;
  } catch {
    return blob;
  }
}

/**
 * Converts any image Blob into PNG so navigator.clipboard.write supports it reliably across Chromium.
 */
async function convertBlobToPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') {
    return blob;
  }
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return blob;
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pngBlob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((res) => resolve(res), 'image/png'),
  );
  return pngBlob ?? blob;
}

export async function copyImageBlobToClipboard(blob: Blob): Promise<void> {
  const pngBlob = await convertBlobToPng(blob);
  const item = new ClipboardItem({ 'image/png': pngBlob });
  await navigator.clipboard.write([item]);
}

export function extractImageFromClipboardEvent(
  event: ClipboardEvent,
): File | null {
  const items = event.clipboardData?.items;
  if (!items) return null;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}
