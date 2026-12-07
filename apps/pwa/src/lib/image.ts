/**
 * Compression côté client avant upload (ADR 001) : redimensionne au carré `size` px, JPEG qualité 0,85.
 * Corrige l'orientation EXIF via createImageBitmap quand disponible.
 */
export async function compressAvatar(file: File, size = 512): Promise<Blob> {
  const bitmap = await (typeof createImageBitmap === 'function'
    ? createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
    : loadImage(file));
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas indisponible');
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  if (!blob) throw new Error('compression impossible');
  return blob;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

/**
 * Compression sans recadrage (pièces d'identité, KYC) : le plus grand côté ramené à `maxSide` px,
 * JPEG qualité 0,85, orientation EXIF corrigée. Une CNI reste entière, contrairement à l'avatar carré.
 */
export async function compressImage(file: Blob, maxSide = 1600): Promise<Blob> {
  const bitmap = await (typeof createImageBitmap === 'function'
    ? createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
    : loadImage(file as File));
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas indisponible');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  if (!blob) throw new Error('compression impossible');
  return blob;
}
