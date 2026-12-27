export type Limits = {
  maxPhotos: number; maxPages: number; maxSide: number; maxImageBytes: number;
  maxTotalBytes: number; mediaTypes: string[]; documentsPerDay: number;
};
export type Page = { mediaType: 'image/jpeg'; data: string };
export type Prepared = { pages: Page[]; hashes: string[]; pdf: boolean };

export function bounds(l: Limits) {
  const cap = (value: number, max: number) => {
    if (!Number.isSafeInteger(value) || value <= 0) throw Error('Attachment limits unavailable.');
    return Math.min(value, max);
  };
  if (!l.mediaTypes?.includes('image/jpeg')) throw Error('JPEG preview is unavailable.');
  return { photos: cap(l.maxPhotos, 4), pages: cap(l.maxPages, 20), side: cap(l.maxSide, 2048),
    image: cap(l.maxImageBytes, 2097152), total: cap(l.maxTotalBytes, 12582912) };
}

export async function prepare(files: File[], limits: Limits, signal: AbortSignal, progress: (msg: string) => void): Promise<Prepared> {
  const max = bounds(limits);
  const pdf = files.some(f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
  if (pdf && files.length !== 1) throw Error('Select one PDF at a time.');
  if (!files.length || files.length > max.photos) throw Error('Select up to ' + max.photos + ' photos.');
  const pages: Page[] = [], hashes: string[] = [];
  let bytes = 0;
  async function encode(canvas: HTMLCanvasElement) {
    try {
      signal.throwIfAborted();
      const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', .85));
      if (!blob || blob.type !== 'image/jpeg') throw Error('Could not create a JPEG preview.');
      bytes += blob.size;
      if (blob.size > max.image || bytes > max.total) throw Error('Images too large. Crop the photos or split the document.');
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(Error('Could not read the image.'));
        reader.readAsDataURL(blob);
      });
      signal.throwIfAborted();
      pages.push({ mediaType: 'image/jpeg', data });
    } finally { canvas.width = canvas.height = 0; }
  }
  for (const file of files) {
    signal.throwIfAborted();
    if (!file.size || file.size > 32 * 1024 * 1024) throw Error('Choose a non-empty file up to 32 MB.');
    progress('Preparing the preview…');
    const data = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', data);
    hashes.push([...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join(''));
    signal.throwIfAborted();
    if (pdf) {
      const { renderPdf } = await import('./pdf');
      await renderPdf(data, max, signal, progress, encode);
    } else {
      const unsupported = 'This photo format can’t be read here. Save it as JPEG or take a screenshot.';
      if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) && !(file.type === '' && /\.hei[cf]$/i.test(file.name))) throw Error(unsupported);
      const image = new Image();
      const url = URL.createObjectURL(file);
      try {
        image.src = url;
        await image.decode().catch(() => { throw Error(unsupported); });
        signal.throwIfAborted();
        // Browser decoding honors EXIF orientation. Only newly painted pixels leave the canvas.
        const { naturalWidth: w, naturalHeight: h } = image;
        const scale = Math.min(1, max.side / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(scale * w));
        canvas.height = Math.max(1, Math.round(scale * h));
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        await encode(canvas);
      } finally { URL.revokeObjectURL(url); }
    }
  }
  return { pages, hashes, pdf };
}
