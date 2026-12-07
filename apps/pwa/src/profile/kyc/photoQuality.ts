/**
 * Contrôle rapide de la photo avant envoi, sur une version réduite (≈ 240 px) :
 * - luminosité moyenne : trop sombre / trop claire ;
 * - netteté : variance du laplacien sur la luminance (faible = floue).
 * Ce sont des conseils, jamais un blocage : l'utilisateur peut garder la photo.
 */
export interface PhotoQuality {
  dark: boolean;
  bright: boolean;
  blurry: boolean;
}

const OK: PhotoQuality = { dark: false, bright: false, blurry: false };

export async function checkPhoto(blob: Blob): Promise<PhotoQuality> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = 240 / Math.max(bitmap.width, bitmap.height);
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return OK;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    const lum = new Float32Array(w * h);
    let sum = 0;
    for (let i = 0; i < w * h; i++) {
      const v = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
      lum[i] = v;
      sum += v;
    }
    const mean = sum / (w * h);
    let lapSum = 0;
    let lapSq = 0;
    let n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const l = lum[i - w]! + lum[i + w]! + lum[i - 1]! + lum[i + 1]! - 4 * lum[i]!;
        lapSum += l;
        lapSq += l * l;
        n++;
      }
    }
    const variance = n ? lapSq / n - (lapSum / n) ** 2 : 0;
    return { dark: mean < 60, bright: mean > 225, blurry: variance < 60 };
  } catch {
    return OK;
  }
}
