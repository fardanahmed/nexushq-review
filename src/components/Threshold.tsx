import { useState } from 'react';

import { caution, parsePairs, table } from '../lib/threshold.ts';

const percent = (share: number) => `${Math.round(share * 100)} %`;

/** From fields that somebody has already checked: what each limit costs, and what it lets through. */
export function Threshold({ example }: { example: string }) {
  const [text, setText] = useState(example);
  const { pairs, skipped } = parsePairs(text);
  const warning = caution(pairs);
  const wrong = pairs.filter(({ right }) => !right).length;
  return (
    <div className="threshold">
      <div>
        <label htmlFor="pairs">Your fields, one a line: how sure the reader was, and right or wrong</label>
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
            ` Not understood: ${skipped.length === 1 ? 'line' : 'lines'} ${skipped.slice(0, 10).join(', ')}${skipped.length > 10 ? ` and ${skipped.length - 10} more` : ''}. Write them like "0.93, right" or "93 %, wrong".`}
        </p>
        {text !== example && (
          <button type="button" onClick={() => setText(example)}>
            Back to the example
          </button>
        )}
      </div>
      <div>
        {warning && <p className="warning">{warning}</p>}
        {pairs.length > 0 && (
          <div className="scroll" role="region" aria-label="What each limit does" tabIndex={0}>
            <table>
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
        )}
      </div>
    </div>
  );
}
