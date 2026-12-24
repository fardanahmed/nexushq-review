import { useEffect, useState } from 'react';
import type { Reading } from '../lib/readers/shape.ts';
import { bothDates, type Entry, type Kind } from '../lib/review.ts';
import { Lens, type Picture } from './Lens.tsx';
import { ReviewDesk } from './ReviewDesk.tsx';

export type Form = Reading & { id: string; title: string; picture: Picture; kinds: Record<string, Kind> };
declare global {
  interface Window {
    /** What somebody pressed before this script was there: see index.astro. */
    early?: string;
    ready?: boolean;
  }
}
const UNREADABLE = 'unreadable';
/** With this seed the one spot check on the first form is "Parcels", which the reader got wrong. The page says so. */
const SEED = 61;

/** The first screen: one value in doubt. The first answer turns the page into the whole desk. */
export function Home({ forms, field: name }: { forms: Form[]; field: string }) {
  const [form, setForm] = useState(forms[0]!);
  const [start, setStart] = useState<Entry[] | null>(null);
  const first = form === forms[0];
  const field = forms[0]!.fields.find((f) => f.name === name)!;
  const press = (answer: string) =>
    setStart([
      { field: field.id, who: 'Person 1', at: new Date().toISOString(), answer: answer === UNREADABLE ? null : answer },
    ]);

  useEffect(() => {
    window.ready = true;
    if (window.early) press(window.early);
  }, []);

  const sentence = (
    <h1>
      Your AI reads the document. <span>A person checks only what it wasn't sure about.</span>
    </h1>
  );
  if (start) {
    return (
      <div className="opened">
        {sentence}
        <div className="intro">
          <label>
            Form{' '}
            <select
              value={form.id}
              onChange={(event) => {
                setForm(forms.find((f) => f.id === event.target.value)!);
                setStart([]);
              }}
            >
              {forms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.title}
                </option>
              ))}
            </select>
          </label>
          <p>
            The form is made up. {form.reader} really read it, and the numbers are its own.
            {first && ' Spot checks are picked at random. This one was picked by us, to show what they are for.'}
          </p>
        </div>
        <ReviewDesk
          key={form.id}
          reading={form}
          pictures={[form.picture]}
          limit={0.8}
          every={5}
          kinds={form.kinds}
          seed={first ? SEED : undefined}
          start={start}
          focus={first}
        />
      </div>
    );
  }
  const box = field.box!;
  return (
    <div className="hero">
      {sentence}
      <div className="document">
        <div className="sheet">
          <img
            src={form.picture.src}
            width={form.picture.width}
            height={form.picture.height}
            alt={`${form.title}, a made-up form for this demo`}
          />
          <span
            className="mark doubt chosen"
            style={{
              left: `${box.x * 100}%`,
              top: `${box.y * 100}%`,
              width: `${box.w * 100}%`,
              height: `${box.h * 100}%`,
            }}
          />
        </div>
      </div>
      <div className="band" role="group" aria-label="One value in doubt">
        <p>
          <span>
            Not sure: <b>{field.value}</b>.
          </span>{' '}
          <span>Which date is it?</span>
        </p>
        {/* Only the left half of the line has writing on it. */}
        <Lens picture={form.picture} box={{ ...box, w: box.w / 2 }} />
        <div className="answers">
          {bothDates(field.value)!.map((date, i) => (
            <button
              key={date}
              type="button"
              className={i ? undefined : 'main'}
              data-answer={date}
              onClick={() => press(date)}
            >
              {date}
            </button>
          ))}
          <button type="button" className="quiet" data-answer={UNREADABLE} onClick={() => press(UNREADABLE)}>
            Can't read it
          </button>
        </div>
      </div>
      <p className="works">
        Works with the output of Amazon Textract, Azure Document Intelligence, Google Document AI, Tesseract, or plain
        JSON. No sign-up. Nothing is uploaded.
      </p>
    </div>
  );
}
