import { c0, c4, c20, c28, c30, c42 } from './classes';
/**
 * The words, in plain English, with the exact term kept alongside for whoever wants it.
 *
 * This is the honest compromise at the heart of the plain-language pass: nothing is hidden from a
 * person who wants the real name, and nothing is forced on a person who only wanted to take a
 * payment. Every entry is two columns — what it means, and what it is called.
 */

import { useState } from 'react';
import Tech from './Tech';

import { WORDS } from '../manual/words';

export default function Glossary() {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = WORDS.filter((entry) =>
    [entry.term, entry.plain, entry.technical].some((value) =>
      value.toLowerCase().includes(needle),
    ),
  );

  return (
    <section className="mt-6 panel" data-panel="glossary" id="glossary">
      <p className="eyebrow">Plain words</p>
      <h2 className="panel-title mt-1">Every term, in English</h2>
      <p className={c20}>
        Next step: set up a wallet, then ring a sale on Sell. Nothing here is required reading.
      </p>
      <label className="mt-3 block" htmlFor="gl-search">
        <span className="eyebrow">Search</span>
        <input
          id="gl-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="sats, paid, seed…"
          className={c4}
        />
      </label>
      <p className="mt-1 text-sm text-muted" role="status">
        {shown.length
          ? `${shown.length} of ${WORDS.length} terms`
          : 'No match. Try “wallet”, “paid” or “address”.'}
      </p>

      {query && (
        <button
          data-clear-terms
          type="button"
          className="min-h-12 text-accent"
          onClick={() => setQuery('')}
        >
          Clear search
        </button>
      )}
      <dl className="mt-4 space-y-3">
        {WORDS.map((entry) => {
          return (
            <div key={entry.term} className={c42} hidden={!shown.includes(entry)}>
              <dt className={c28} data-term={entry.term}>{needle ? entry.term : entry.term.split(' · ')[0]}</dt>
              <dd className={c30}>{entry.plain}</dd>
              <Tech>
                <dd className={c0}>
                  <span className="opacity-70">Exact term: </span>
                  {entry.technical}
                </dd>
              </Tech>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
