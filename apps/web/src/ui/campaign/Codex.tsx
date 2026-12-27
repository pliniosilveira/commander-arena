/**
 * The codex (issue 1175): who and what the story has shown so far, beside it. People and factions with the attitude they show the
 * player, and the real cards the story named, filed by card type: places, spells, items, creatures. An entry with a card opens it.
 * On a narrow screen it is a drawer behind the story's "Codex" button.
 */
import { useState } from 'react';
import type { Attitude, CodexItem, CodexView } from './codex-model';
import { SECTIONS } from './codex-model';

const ATTITUDE_WORDS: Readonly<Record<Attitude, string>> = {
  hostile: 'Hostile',
  wary: 'Wary',
  neutral: 'Neutral',
  friendly: 'Friendly',
  ally: 'Ally',
};

function Entry({ item }: { item: CodexItem }) {
  const [open, setOpen] = useState(false);
  const full = item.art?.full ?? null;
  const row = (
    <>
      {item.art?.crop != null ? (
        <img className="cmp-codex-art" src={item.art.crop} alt="" loading="lazy" />
      ) : (
        <span className="cmp-codex-art cmp-codex-initial" aria-hidden="true">
          {item.name.replace(/^the /i, '').charAt(0).toUpperCase()}
        </span>
      )}
      <span className="cmp-codex-text">
        <span className="cmp-codex-name">
          {item.name}
          {item.fresh && <span className="cmp-codex-new">New</span>}
        </span>
        {item.attitude !== null && (
          <span className={`cmp-attitude cmp-attitude-${item.attitude}`}>
            {ATTITUDE_WORDS[item.attitude]}
            {item.was !== null && <small> (was {ATTITUDE_WORDS[item.was].toLowerCase()})</small>}
          </span>
        )}
      </span>
    </>
  );
  return (
    <li>
      {full === null ? (
        <div className="cmp-codex-row">{row}</div>
      ) : (
        <button
          type="button"
          className="cmp-codex-row"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {row}
        </button>
      )}
      {open && full !== null && (
        <img className="cmp-codex-card" src={full} alt={item.art?.card ?? item.name} />
      )}
    </li>
  );
}

function Section({ title, items }: { title: string; items: readonly CodexItem[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h4>
        {title} <small>{items.length}</small>
      </h4>
      <ul>
        {items.map((item) => (
          <Entry key={`${item.name}\n${item.art?.card ?? ''}`} item={item} />
        ))}
      </ul>
    </section>
  );
}

export function Codex({
  view,
  open,
  onClose,
}: {
  view: CodexView;
  /** Whether the drawer of a narrow screen is out; a wide screen always shows the codex. */
  open: boolean;
  onClose: () => void;
}) {
  return (
    <aside className={`cmp-codex${open ? ' is-open' : ''}`} aria-labelledby="cmp-codex-h">
      <div className="cmp-codex-head">
        <h3 id="cmp-codex-h">Codex</h3>
        <button type="button" className="scr-link cmp-codex-close" onClick={onClose}>
          Close
        </button>
      </div>
      {view.count === 0 && (
        <p className="cmp-help">
          The people you meet, the places you see and the spells cast around you are kept here.
        </p>
      )}
      {SECTIONS.map(({ id, title }) => (
        <Section key={id} title={title} items={view.sections[id]} />
      ))}
      <Section title="Factions" items={view.factions} />
    </aside>
  );
}
