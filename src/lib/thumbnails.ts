const MAX_THUMB_DIM = 160;
const MAX_THUMB_BASE64_LENGTH = 24000;

export async function createImageThumbnail(file: File): Promise<string | undefined> {
  if (!file.type.startsWith('image/')) return undefined;
  if (file.type === 'image/svg+xml') return undefined;

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        const scale = Math.min(1, MAX_THUMB_DIM / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round((img.width || 1) * scale));
        const height = Math.max(1, Math.round((img.height || 1) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let dataUrl = canvas.toDataURL('image/jpeg', 0.68);
        if (dataUrl.length > MAX_THUMB_BASE64_LENGTH) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.42);
        }
        if (dataUrl.length > MAX_THUMB_BASE64_LENGTH) {
          resolve(undefined);
          return;
        }
        resolve(dataUrl);
      } catch {
        resolve(undefined);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(undefined);
    };

    img.src = objectUrl;
  });
}

export function triggerBlobDownload(blob: Blob, safeFileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeFileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function triggerHaptic(durationMs = 15): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // ignore unsupported vibration API errors
  }
}

export function generateDemoPhotoDataUrl(variant: 'cobalt' | 'cyan'): string {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const grad = ctx.createLinearGradient(0, 0, 480, 360);
  if (variant === 'cobalt') {
    grad.addColorStop(0, '#0F172A');
    grad.addColorStop(0.5, '#1D5BFF');
    grad.addColorStop(1, '#7DD3FC');
  } else {
    grad.addColorStop(0, '#082F49');
    grad.addColorStop(0.55, '#0284C7');
    grad.addColorStop(1, '#67E8F9');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 480, 360);

  // Minimal geometric horizon arcs
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  for (let i = 1; i <= 4; i++) {
    ctx.beginPath();
    ctx.arc(240, 290, 56 * i, Math.PI, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(240, 170, 42, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = variant === 'cobalt' ? 'rgba(29,91,255,0.25)' : 'rgba(8,47,73,0.25)';
  ctx.beginPath();
  ctx.arc(252, 162, 16, 0, Math.PI * 2);
  ctx.fill();

  return canvas.toDataURL('image/jpeg', 0.82);
}
