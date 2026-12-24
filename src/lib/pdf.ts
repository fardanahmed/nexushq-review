import type { Picture } from '../components/Lens.tsx';

// shortcut: the first 20 pages, draw a page when it is needed when somebody brings longer ones
export const MAX_PAGES = 20;

/** Draws the pages of a PDF. The library is loaded only when somebody opens one. */
export async function drawPdf(bytes: ArrayBuffer): Promise<{ pictures: Picture[]; count: number }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const files = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/pdfjs/`;
  pdfjs.GlobalWorkerOptions.workerSrc = `${files}pdf.worker.min.mjs`;
  // The decoders for fax and JPEG 2000 scans as plain scripts: our pages do not allow WebAssembly.
  const task = pdfjs.getDocument({ data: bytes, useWasm: false, wasmUrl: files, cMapUrl: `${files}cmaps/` });
  const pdf = await task.promise;
  const pictures: Picture[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, MAX_PAGES); n++) {
    const page = await pdf.getPage(n);
    const one = page.getViewport({ scale: 1 });
    // Sharp enough to read, and small enough for the canvas of a phone.
    const view = page.getViewport({ scale: Math.min(1600 / one.width, Math.sqrt(12e6 / (one.width * one.height))) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(view.width);
    canvas.height = Math.ceil(view.height);
    await page.render({ canvas, viewport: view }).promise;
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.85));
    if (!blob) throw new Error('The page could not be drawn.');
    pictures.push({ src: URL.createObjectURL(blob), width: canvas.width, height: canvas.height });
  }
  const count = pdf.numPages;
  await task.destroy();
  return { pictures, count };
}
