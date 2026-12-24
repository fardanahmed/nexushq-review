import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Field, Reading } from '../lib/readers/shape.ts';
import {
  asked,
  bothDates,
  changes,
  doubts,
  latest,
  limitFor,
  outcome,
  percent,
  repeats,
  KINDS,
  results,
  spotChecks,
  toCsv,
  toJson,
  withExpected,
  type Entry,
  type Job,
  type Kind,
} from '../lib/review.ts';
import { Lens, type Picture } from './Lens.tsx';

type Props = {
  reading: Reading;
  /** One picture for each page. A page without one is not shown. */
  pictures?: (Picture | undefined)[];
  /** Below this, a person looks. 0 to 1. */
  limit?: number;
  /** Ids of fields that two different people have to check. */
  two?: string[];
  /** What a field is for, by its id. An impossible value goes to a person, however sure the reader is. */
  kinds?: Record<string, Kind>;
  /** Another limit for a kind of field. */
  limits?: Partial<Record<Kind, number>>;
  /** One in how many sure fields a person looks at as well. 0 for none. */
  every?: number;
  /** Which ones: by chance, unless a number is given. */
  seed?: number;
  /** Answers that were given before the desk opened. */
  start?: Entry[];
  /** Moves the focus to the first open field. */
  focus?: boolean;
  /** Called after every change. */
  onChange?: (job: Job) => void;
  /** Called when the answers were downloaded. */
  onSave?: () => void;
};

const STEP = 200;
const WORDS: Record<Kind, string> = {
  date: 'a date',
  time: 'a time',
  amount: 'an amount, like 1,791.93',
  number: 'a number',
  code: 'a code, like CZ-97993',
  email: 'an email address',
};

/** An empty or a silly limit: nobody is sure, so everything is checked. */
const share = (text: string) => {
  const number = text.trim() === '' ? NaN : Number(text);
  return number >= 0 && number <= 100 ? number / 100 : 1.01;
};

const SPOTS = [0, 3, 5, 10, 20, 50];

function save(name: string, type: string, text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

export function ReviewDesk({
  reading: given,
  pictures = [],
  limit: first = 0.9,
  two: marked = [],
  kinds: known = {},
  limits: own = {},
  every: often = 20,
  seed: fixed,
  start = [],
  focus = false,
  onChange,
  onSave,
}: Props) {
  const [log, setLog] = useState(start);
  const [who, setWho] = useState('Person 1');
  const [limitText, setLimitText] = useState(String(Math.round(first * 100)));
  const [two, setTwo] = useState(marked);
  const [kinds, setKinds] = useState(known);
  const [limitTexts, setLimitTexts] = useState(() =>
    Object.fromEntries(Object.entries(own).map(([kind, share]) => [kind, String(Math.round(share * 100))])),
  );
  const [expected, setExpected] = useState<string[]>([]);
  const [every, setEvery] = useState(often);
  const [seed] = useState(() => fixed ?? Math.floor(Math.random() * 2 ** 32));
  const [shown, setShown] = useState(STEP);
  const [setup, setSetup] = useState(false);
  const [said, setSaid] = useState('');

  const limit = share(limitText);
  // Kept while somebody types: a long result has thousands of words.
  const { reading, job, needed, passed, rows } = useMemo(() => {
    const reading = withExpected(given, expected, log);
    const limits = Object.fromEntries(
      Object.entries(limitTexts).flatMap(([kind, text]) => (text.trim() ? [[kind, share(text)]] : [])),
    );
    const job: Job = { reading, limit, limits, two, kinds, log, every, seed };
    const answered = new Set(log.map((e) => e.field));
    const asks = (f: Field) => !!asked(f, job) || answered.has(f.id);
    return {
      reading,
      job,
      needed: reading.fields.filter(asks),
      passed: reading.fields.filter((f) => !asks(f)),
      rows: new Map(results(job).map((row, i) => [reading.fields[i]!.id, row])),
    };
  }, [given, expected, limit, limitTexts, two, kinds, log, every, seed]);
  const where = (field: Field, record = log) => outcome(field, record, two.includes(field.id));
  /** What this person can still do: a field that waits for somebody else is not theirs. */
  const mine = (field: Field, record = log, name = who) => {
    const { status } = where(field, record);
    return status === 'open' || status === 'differ' || (status === 'second' && !latest(record, field, name, true));
  };

  const [chosen, setChosen] = useState<string | null>(() => needed.find((f) => mine(f))?.id ?? null);
  const field = reading.fields.find((f) => f.id === chosen);
  /** What stands in the box first: the answer that was given, or else what the reader says. */
  const before = (f: Field | undefined, record = log) =>
    (f && (latest(record, f, who, two.includes(f.id))?.answer ?? f.value)) ?? '';
  const [typed, setTyped] = useState(() => before(field));
  const move = useRef(focus);
  const input = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLHeadingElement>(null);
  const end = useRef<HTMLParagraphElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const id = useId();

  const choose = (next: Field | undefined, record = log) => {
    move.current = true;
    setChosen(next?.id ?? null);
    setTyped(before(next, record));
  };

  useEffect(() => {
    const box = field?.box;
    const view = paper.current;
    const sheet = view?.firstElementChild;
    if (box && view && sheet) {
      view.scrollTo({
        left: (box.x + box.w / 2) * sheet.clientWidth - view.clientWidth / 2,
        top: (box.y + box.h / 2) * sheet.clientHeight - view.clientHeight / 2,
      });
    }
    if (!move.current) return;
    move.current = false;
    // First the page, then the field: on a wide screen both fit, on a phone the page sticks to the top.
    view?.scrollIntoView({ block: 'nearest' });
    card.current?.closest('form')!.scrollIntoView({ block: 'nearest' });
    // On a phone, a focused input opens the keyboard over the page. There the heading of the field gets the focus.
    if (!field) end.current?.focus();
    else if (matchMedia('(pointer: coarse)').matches) card.current?.focus();
    else {
      input.current?.focus();
      input.current?.select();
    }
  }, [chosen, log.length]);

  useEffect(() => onChange?.(job), [job]);

  const answer = (to: Field, text: string | null) => {
    const place = needed.indexOf(to);
    // The next one down the page. The field itself comes last, when its answers differ.
    const order = [...needed.slice(place + 1), ...needed.slice(0, place + 1)];
    if (repeats(log, to, who, two.includes(to.id), text)) {
      setSaid(`${to.name}: no change.`);
      return choose(order.find((f) => mine(f)));
    }
    const record = [
      ...log,
      { field: to.id, who: who.trim() || 'Somebody', at: new Date().toISOString(), answer: text },
    ];
    setLog(record);

    const { did, answer: now } = changes({ reading, log: record }).at(-1)!;
    const { status } = where(to, record);
    setSaid(
      `${to.name}: ${did}${did === 'corrected' ? ` to ${now || 'empty'}` : ''}.` +
        (status === 'second'
          ? ' A second person has to check it too.'
          : status === 'differ'
            ? ' The two answers differ.'
            : ''),
    );
    choose(
      order.find((f) => mine(f, record)),
      record,
    );
  };

  const open = needed.filter((f) => where(f).status !== 'done');
  const waiting = open.filter((f) => !mine(f));
  const page = field?.page ?? 1;
  const picture = pictures[page - 1];
  const record = changes({ reading, log });
  const spots = spotChecks(job);
  const stateOf = (f: Field) => {
    const { status } = where(f);
    if (status === 'done') return rows.get(f.id)!.state;
    return {
      open: asked(f, job) === 'spot check' ? 'spot check' : 'not checked yet',
      second: 'waits for a second person',
      differ: 'answers differ',
    }[status];
  };
  const valueOf = (f: Field) => (where(f).status === 'done' ? rows.get(f.id)!.value : f.value);
  const used = KINDS.filter((kind) => Object.values(kinds).includes(kind));

  const line = (f: Field) => (
    <li key={f.id} className={chosen === f.id ? 'chosen' : ''}>
      {chosen === f.id ? (
        form(f)
      ) : (
        <button type="button" className="field" onClick={() => choose(f)}>
          <span className="name">{f.name}</span>
          <span className="value">{valueOf(f) || <i>{where(f).status === 'done' ? 'no value' : 'not found'}</i>}</span>
          <span className={`state ${where(f).status} ${asked(f, job) === 'spot check' ? 'spot' : ''}`}>
            {needed.includes(f) ? stateOf(f) : `reader: ${percent(f.confidence!)}`}
          </span>
        </button>
      )}
    </li>
  );

  const form = (f: Field) => {
    const { status, answers } = where(f);
    const reasons = doubts(f, limitFor(kinds[f.id], job), kinds[f.id]);
    const dates = bothDates(f.value);
    const same = typed.trim() === f.value.trim();
    const kept = repeats(log, f, who, two.includes(f.id), typed);
    const seen = !!latest(log, f, who, true);
    return (
      <form
        className={`card ${{ doubt: 'doubt', 'spot check': 'spotted', 'two people': '' }[asked(f, job) ?? 'two people']}`}

        onSubmit={(event) => {
          event.preventDefault();
          answer(f, typed);
        }}
      >
        <h3 tabIndex={-1} ref={card}>
          {f.name}
        </h3>
        <p className="why" id={`${id}why`}>
          {asked(f, job) === 'spot check' && <b className="spot">Spot check. </b>}
          {!f.value.trim()
            ? 'Not found. Type what it says.'
            : reasons.length
              ? `Not sure: ${reasons.join(', and ')}.`
              : f.confidence !== null && `The reader says ${percent(f.confidence)}.`}
          {!f.box && f.value.trim() && ' The reader does not say where it stands.'}
        </p>
        {status === 'done' && (
          <p className="state done">
            {stateOf(f)} by {answers.map((e) => e.who.trim()).join(' and ')}
          </p>
        )}
        {status === 'second' && !seen && (
          <p>One person has checked this field. You do not see the answer, so that two people really look.</p>
        )}
        {status === 'second' && seen && (
          <p>You have checked this field. Now another person has to: write their name at the top.</p>
        )}
        {status === 'differ' && (
          <p>
            The answers differ: {answers.map((e) => `${e.who.trim()}: ${e.answer ?? "can't be read"}`).join(', ')}. One
            of you has to look again.
          </p>
        )}
        {picture && f.box && <Lens picture={picture} box={f.box} />}
        <label htmlFor={`${id}value`}>What does it say?</label>
        <input
          id={`${id}value`}
          ref={input}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          aria-describedby={`${id}why`}
          autoComplete="off"
          spellCheck={false}
        />
        <div className="answers">
          {dates?.map((date) => (
            <button type="button" key={date} onClick={() => answer(f, date)}>
              {date}
            </button>
          ))}
          <button type="submit" className="main">
            {kept
              ? 'Keep it'
              : !typed.trim()
                ? "It's empty"
                : same
                  ? dates
                    ? 'Accept as written'
                    : 'Accept'
                  : 'Save correction'}
          </button>
          <button type="button" onClick={() => answer(f, null)}>
            Can't read it
          </button>
        </div>
        <details>
          <summary>Set up this field</summary>
          <label>
            This field is{' '}
            <select
              value={kinds[f.id] ?? ''}
              onChange={(event) => setKinds({ ...kinds, [f.id]: (event.target.value || undefined) as Kind })}
            >
              <option value="">anything</option>
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {WORDS[kind]}
                </option>
              ))}
            </select>
          </label>
          <label className="tick">
            <input
              type="checkbox"
              checked={two.includes(f.id)}
              onChange={(event) =>
                setTwo(event.target.checked ? [...two, f.id] : two.filter((other) => other !== f.id))
              }
            />
            Two people have to check this field
          </label>
        </details>
      </form>
    );
  };

  const list = (fields: Field[]) => <ol>{fields.slice(0, shown).map(line)}</ol>;

  return (
    <section className="desk" aria-label="Review desk">
      <details
        className="settings"
        open={setup || (waiting.length > 0 && waiting.length === open.length)}
        onToggle={(event) => setSetup(event.currentTarget.open)}
      >
        <summary>
          {who.trim() || 'Somebody'} checks everything below {limit > 1 ? '100 %, and the rest too' : `${limitText} %`}
          {limit <= 1 && every > 0 && `, and 1 in ${every} of the sure ones`}
        </summary>
        <div>
          <label>
            Checked by{' '}
            <input value={who} onChange={(event) => setWho(event.target.value)} autoComplete="off" maxLength={60} />
          </label>
          <label>
            A person checks everything below{' '}
            <span className="unit">
              <input
                type="number"
                min="0"
                max="100"
                value={limitText}
                onChange={(event) => setLimitText(event.target.value)}
              />{' '}
              %
            </span>
          </label>
          <label>
            Spot checks{' '}
            <select value={every} onChange={(event) => setEvery(Number(event.target.value))}>
              {[...new Set([...SPOTS, every])].map((n) => (
                <option key={n} value={n}>
                  {n ? `1 in ${n} of the sure ones` : 'none'}
                </option>
              ))}
            </select>
          </label>
          {used.length > 0 && (
            <fieldset>
              <legend>Another limit for one kind of field, in %</legend>
              {used.map((kind) => (
                <label key={kind}>
                  {kind}{' '}
                  <input
                    type="number"
                    min="0"
                    max="100"
                    placeholder={limitText}
                    value={limitTexts[kind] ?? ''}
                    onChange={(event) => setLimitTexts({ ...limitTexts, [kind]: event.target.value })}
                  />
                </label>
              ))}
            </fieldset>
          )}
          <label className="expected">
            Fields that have to be there, one a line
            <textarea rows={2} onBlur={(event) => setExpected(event.target.value.split('\n'))} spellCheck={false} />
          </label>
        </div>
      </details>

      <div className="page">
        {picture ? (
          <div
            className="paper"
            role="region"
            tabIndex={0}
            ref={paper}
            aria-label={`Page ${page} of ${reading.pages.length}`}
          >
            <div className="sheet" style={{ aspectRatio: `${picture.width} / ${picture.height}` }}>
              <img src={picture.src} alt="The page that was read" />
              {/* The same as the list beside it, for people with a mouse. */}
              {reading.fields
                .filter((f) => f.page === page && f.box)
                .map((f) => (
                  <span
                    key={f.id}
                    aria-hidden="true"
                    className={`mark ${chosen === f.id ? 'chosen' : ''} ${where(f).status === 'open' && asked(f, job) === 'doubt' ? 'doubt' : ''}`}
                    style={{
                      left: `${f.box!.x * 100}%`,
                      top: `${f.box!.y * 100}%`,
                      width: `${f.box!.w * 100}%`,
                      height: `${f.box!.h * 100}%`,
                    }}
                    onClick={() => choose(f)}
                  />
                ))}
            </div>
          </div>
        ) : (
          <p>There is no picture of this page. Add it, and you see where each field stands.</p>
        )}
      </div>

      <div className="fields">
        <h2>
          {needed.length === 1 ? '1 field needs a person' : `${needed.length} fields need a person`}
          {open.length < needed.length && `, ${needed.length - open.length} done`}
        </h2>
        <p className="keys">Enter accepts. Type to correct. Tab goes to the other answers.</p>
        {list(needed)}
        {!open.some((f) => mine(f)) && (
          <p className="end" tabIndex={-1} ref={end}>
            {waiting.length
              ? `${waiting.length === 1 ? '1 field waits' : `${waiting.length} fields wait`} for a second person. Let them write their name at the top.`
              : 'Nothing is left to check.'}
          </p>
        )}
        {spots.looked_at > 0 && (
          <p className="spots">
            Spot checks: {spots.looked_at} looked at, {spots.wrong} {spots.wrong === 1 ? 'was' : 'were'} wrong.
            {spots.wrong > 0 &&
              ' The reader was sure and still wrong: the limit may be too low, or the pages look different from before, for example from another scanner.'}
          </p>
        )}
        <h2>
          {passed.length === 1
            ? '1 field went through without you'
            : `${passed.length} fields went through without you`}
        </h2>
        {list(passed)}
        {Math.max(needed.length, passed.length) > shown && (
          <button type="button" onClick={() => setShown(shown + STEP)}>
            Show {STEP} more
          </button>
        )}

        <h2>What people did</h2>
        {record.length ? (
          <ol className="record">
            {record.map((r, i) => (
              <li key={i}>
                <time dateTime={r.at}>{new Date(r.at).toLocaleTimeString()}</time> {r.who}, {r.field}: {r.did}
                {r.did === 'corrected' && (
                  <>
                    , from <q>{r.read || 'empty'}</q> to <q>{r.answer || 'empty'}</q>
                  </>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p>Nothing yet.</p>
        )}
        <div className="answers">
          <button type="button" onClick={() => (save('review.json', 'application/json', toJson(job)), onSave?.())}>
            Download JSON
          </button>
          <button type="button" onClick={() => (save('review.csv', 'text/csv', toCsv(job)), onSave?.())}>
            Download CSV
          </button>
        </div>
        {open.length > 0 && (
          <p>
            {open.length === 1 ? '1 field still waits. It is' : `${open.length} fields still wait. They are`} in the
            file without a value.
          </p>
        )}
      </div>
      <p className="said" role="status">
        {said}
      </p>
    </section>
  );
}
