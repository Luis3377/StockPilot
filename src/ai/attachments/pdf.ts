import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = worker;

export async function renderPdf(data: ArrayBuffer, max: { pages: number; side: number }, signal: AbortSignal,
  progress: (message: string) => void, encode: (canvas: HTMLCanvasElement) => Promise<void>) {
  signal.throwIfAborted();
  const task = getDocument({ data, useWorkerFetch: false, useWasm: false, stopAtErrors: true });
  const abort = () => { void task.destroy().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const doc = await task.promise.catch(e => {
      throw Error(e.name === 'PasswordException' ? 'This PDF is password-protected.' : 'This PDF could not be read.');
    });
    if (doc.numPages > max.pages) throw Error('This PDF has ' + doc.numPages + ' pages. StockPilot reads up to ' + max.pages + '. Split it first.');
    for (let i = 1; i <= doc.numPages; i++) {
      signal.throwIfAborted();
      progress('Rendering page ' + i + ' of ' + doc.numPages + '…');
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: max.side / Math.max(base.width, base.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      try {
        await page.render({ viewport, canvas }).promise;
        await encode(canvas);
      } finally { page.cleanup(); }
    }
  } finally {
    signal.removeEventListener('abort', abort);
    if (!signal.aborted) await task.destroy();
  }
}
