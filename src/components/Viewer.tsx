import { useEffect, useRef, useState, type DragEvent } from 'react';
import { drawPdf, MAX_PAGES } from '../lib/pdf.ts';
import { CannotRead, read, type Reading, type Size } from '../lib/readers/index.ts';
import type { Job } from '../lib/review.ts';
import type { Picture } from './Lens.tsx';
import { ReviewDesk } from './ReviewDesk.tsx';

type Answer = { name: string; text: string; reading: Reading };

function drawPicture(file: File): Promise<Picture> {
  return new Promise((done, failed) => {
    const src = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => done({ src, width: image.naturalWidth || 1000, height: image.naturalHeight || 1000 });
    image.onerror = () => {
      URL.revokeObjectURL(src);
      failed(new CannotRead('This browser cannot show this kind of picture. PNG, JPEG and WebP work.'));
    };
    image.src = src;
  });
}

const isPdf = async (file: File) => (await file.slice(0, 1024).text()).includes('%PDF-');
/** By its first bytes: PNG, JPEG, GIF, BMP, WebP, TIFF, and HEIC or AVIF. Not every browser knows the type of every file. */
async function isPicture(file: File) {
  const start = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  return (
    file.type.startsWith('image/') || /^(\x89PNG|\xff\xd8\xff|GIF8|BM|RIFF.{4}WEBP|II\*\0|MM\0\*|.{4}ftyp)/s.test(start)
  );
}

/** The number of the first page that is not turned or cut like the one the reader saw, or 0. 3 % is for rounding. */
const otherShape = (pages: Size[], pictures: Picture[]) =>
  1 +
  pages.findIndex(({ width, height }, i) => {
    const picture = pictures[i];
    if (!picture || !width || !height) return false;
    return Math.abs((width * picture.height) / (height * picture.width) - 1) > 0.03;
  });

/** Opens the answer of a reader, and the page it belongs to. Both stay in this tab. */
export function Viewer() {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [round, setRound] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const job = useRef<Job>(null);
  const saved = useRef(0);
  const odd = answer ? otherShape(answer.reading.pages, pictures) : 0;
  const unsaved = () => (job.current?.log.length ?? 0) > saved.current;

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (unsaved()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  const open = async (files: File[]) => {
    if (!files.length || busy) return;
    setBusy(true);
    const wrong: string[] = [];
    const drawn: Picture[] = [];
    let next: { name: string; text: string } | null = null;
    for (const file of files) {
      try {
        if (await isPdf(file)) {
          const { pictures: pages, count } = await drawPdf(await file.arrayBuffer());
          drawn.push(...pages);
          if (count > MAX_PAGES) wrong.push(`${file.name} has ${count} pages. The first ${MAX_PAGES} are shown.`);
        } else if (await isPicture(file)) drawn.push(await drawPicture(file));
        else {
          const text = await file.text();
          read(text);
          if (next) wrong.push(`${next.name} was not opened: one result at a time.`);
          next = { name: file.name, text };
        }
      } catch (error) {
        const why =
          error instanceof CannotRead ? error.message : 'It could not be opened. It may be damaged or locked.';
        wrong.push(`${file.name}: ${why}`);
      }
    }
    setProblems(wrong);
    setBusy(false);
    if (next && unsaved() && !window.confirm('Your answers are not downloaded yet. Open the new file without them?')) {
      return;
    }
    const pages = drawn.length ? drawn : pictures;
    // A new result starts from the beginning, and an old picture does not belong to it.
    const shown = next && answer ? drawn : pages;
    if (drawn.length || (next && answer)) pictures.forEach(({ src }) => URL.revokeObjectURL(src));
    if (next) {
      saved.current = 0;
      setRound(round + 1);
    }
    setPictures(shown);
    const from = next ?? answer;
    // Some readers give places in pixels only. With the picture there, they can be worked out: read again.
    if (from) setAnswer({ name: from.name, text: from.text, reading: read(from.text, shown[0]) });
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void open([...event.dataTransfer.files]);
  };

  return (
    <div
      onDragOver={(event) => (event.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      <div className={`drop ${over ? 'over' : ''}`}>
        <label>
          <b>{answer ? 'Open another file, or add the page' : 'Choose files'}</b>
          <input
            type="file"
            multiple
            accept=".json,.tsv,.pdf,application/json,application/pdf,image/*"
            onChange={(event) => {
              void open([...(event.target.files ?? [])]);
              event.target.value = '';
            }}
          />
        </label>
        <p>
          {answer
            ? `Open: ${answer.name}${pictures.length ? '' : '. Add the picture or PDF of the page to see where each field stands.'}`
            : 'Or drop them here: the JSON of your software, and the picture or PDF of the page.'}
        </p>
      </div>
      <div role="alert">
        {problems.map((problem) => (
          <p className="problem" key={problem}>
            {problem}
          </p>
        ))}
        {odd > 0 && (
          <p className="problem">
            Page {odd} has another shape than the page your software saw, so the marks can be in the wrong place. Add
            the very file it read.
          </p>
        )}
      </div>
      <p role="status">
        {busy ? 'Opening.' : !answer && pictures.length ? 'The page is here. Now add the JSON of your software.' : ''}
      </p>
      {answer && (
        <>
          <p>
            {answer.reading.reader}: {answer.reading.fields.length}{' '}
            {answer.reading.fields.length === 1 ? 'field' : 'fields'} on {answer.reading.pages.length}{' '}
            {answer.reading.pages.length === 1 ? 'page' : 'pages'}.
          </p>
          {answer.reading.note && <p className="problem">{answer.reading.note}</p>}
          <ReviewDesk
            key={round}
            reading={answer.reading}
            pictures={pictures}
            focus
            onChange={(now) => {
              job.current = now;
            }}
            onSave={() => {
              saved.current = job.current?.log.length ?? 0;
            }}
          />
        </>
      )}
    </div>
  );
}
