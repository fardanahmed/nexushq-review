import { useState } from 'react';
import { byKind, caution, parsePairs, table, type Pair } from '../lib/threshold.ts';

const percent = (share: number) => `${Math.round(share * 100)} %`;

const bad = (pairs: Pair[]) => pairs.filter(({ right }) => !right).length;

function Table({ pairs, name }: { pairs: Pair[]; name: string }) {
  const wrong = bad(pairs);
  return (
    <div className="scroll" role="region" aria-label={`What each limit does: ${name}`} tabIndex={0}>
      <table>
        <caption>{name}</caption>
        <thead>
          <tr>
            <th scope="col">A person checks below</th>
            <th scope="col">Fields to check</th>
            <th scope="col">Wrong fields nobody sees</th>
          </tr>
        </thead>
        <tbody>
          {table(pairs).map((row) => (
            <tr key={row.limit}>
              <th scope="row">{percent(row.limit)}</th>
              <td>
                {row.check} of {pairs.length} ({percent(row.checkShare)})
              </td>
              <td>
                {row.slipShare === null ? 'none is wrong' : `${row.slip} of ${wrong} (${percent(row.slipShare)})`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** From fields that somebody has already checked: what each limit costs, and what it lets through. */
export function Threshold({ example }: { example: string }) {
  const [text, setText] = useState(example);
  const { pairs, skipped } = parsePairs(text);
  const warning = caution(pairs);
  const wrong = bad(pairs);
  const kinds = byKind(pairs);
  const few = kinds.filter(([, own]) => caution(own));
  return (
    <div className="threshold">
      <div>
        <label htmlFor="pairs">
          Your fields, one a line: how sure the software was, right or wrong, and if you like the kind
        </label>
        <textarea
          id="pairs"
          rows={14}
          value={text}
          onChange={(event) => setText(event.target.value)}
          spellCheck={false}
          aria-describedby="skipped"
        />
        <p id="skipped" role="status">
          {pairs.length} {pairs.length === 1 ? 'field' : 'fields'}, {wrong} wrong.
          {skipped.length > 0 &&
            ` Not understood: ${skipped.length === 1 ? 'line' : 'lines'} ${skipped.slice(0, 10).join(', ')}${skipped.length > 10 ? ` and ${skipped.length - 10} more` : ''}. Write them like "0.93, right" or "93 %, wrong, code".`}
        </p>
        {text !== example && (
          <button type="button" onClick={() => setText(example)}>
            Back to the example
          </button>
        )}
      </div>
      <div>
        {warning && <p className="warning">{warning}</p>}
        {pairs.length > 0 && <Table pairs={pairs} name="All fields" />}
        {kinds
          .filter(([, own]) => !caution(own))
          .map(([kind, own]) => (
            <Table key={kind} pairs={own} name={`Only ${kind}`} />
          ))}
        {few.length > 0 && (
          <p>
            Too few for a limit of their own:{' '}
            {few.map(([kind, own]) => `${kind} (${own.length}, ${bad(own)} wrong)`).join(', ')}. It takes about 20 wrong
            fields of a kind before one more or less stops changing the picture.
          </p>
        )}
      </div>
    </div>
  );
}
