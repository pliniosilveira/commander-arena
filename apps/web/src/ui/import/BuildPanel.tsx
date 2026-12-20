/**
 * "Build with Claude" (issue 1174): the player describes a deck in their own words, Claude builds it with the deck
 * builder's tools, and the finished list goes through the normal import (`onDeck`), which checks it, shows its report
 * and saves it. The player can then ask for changes in the same conversation.
 *
 * Needs the player's Anthropic key (the Claude opponent's settings); without one the panel says where to add it.
 */
import { useRef, useState } from 'react';
import type { BuilderApi } from '../../builder/agent';
import { createBuilderApi } from '../../builder/claude';
import { BuilderConversation, type ConversationLine } from '../../builder/conversation';
import { replyBlocks, type Span } from '../../builder/reply-format';
import { BuilderSession } from '../../builder/session';
import { callCostUsd } from '../../game/claude/prices';
import { readKey, readMode } from '../../game/claude/settings';
import type { ImportEnvironment } from '../../import/types';
import { useActions } from '../store-context';

type Line = ConversationLine;

const EXAMPLE =
  'A casual elf deck with Lathril as commander, lots of tokens, no infinite combos. Include Elvish Archdruid.';

/** One reply of Claude's: paragraphs, lists and bold, drawn as elements (never as HTML). */
export function ClaudeReply({ text }: { text: string }) {
  const spans = (list: readonly Span[]) =>
    list.map((span, i) =>
      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of spans
      span.bold ? <strong key={i}>{span.text}</strong> : <span key={i}>{span.text}</span>,
    );
  return (
    <div className="imp-build-reply">
      {replyBlocks(text).map((block, i) =>
        block.kind === 'paragraph' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of blocks
          <p key={i}>
            {i === 0 ? <strong>Claude: </strong> : null}
            {spans(block.spans)}
          </p>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of blocks
          <ul key={i}>
            {block.items.map((item, j) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list of items
              <li key={j}>{spans(item)}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

export interface BuildPanelProps {
  readonly env: ImportEnvironment;
  /** Called with each finished deck, always under the conversation's first name: the page imports, shows and saves it. */
  readonly onDeck: (name: string, text: string) => void;
  /** Test seam: the API to talk to instead of Anthropic's. */
  readonly api?: BuilderApi;
}

export function BuildPanel({ env, onDeck, api: givenApi }: BuildPanelProps) {
  const actions = useActions();
  const [key] = useState(() => readKey());
  const [lines, setLines] = useState<readonly Line[]>([]);
  const [draft, setDraft] = useState('');
  const [running, setRunning] = useState(false);
  const [cost, setCost] = useState(0);
  const conversation = useRef<BuilderConversation | null>(null);

  const { search, support, client } = env;
  if (search === undefined || support === undefined || client === undefined) return null;

  if (key === null && givenApi === undefined) {
    return (
      <section className="imp-section" aria-labelledby="imp-build-h">
        <h2 id="imp-build-h">Build a deck with Claude</h2>
        <p className="imp-note">
          Describe the deck you want and Claude builds it from cards the game can play. It uses your
          own Anthropic API key, the one the Claude opponent uses.
        </p>
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          onClick={() => actions.openClaude()}
        >
          Add your API key
        </button>
      </section>
    );
  }

  const add = (line: Line) => setLines((all) => [...all, line]);

  const send = async () => {
    const message = draft.trim();
    if (message === '' || running) return;
    setDraft('');
    setRunning(true);
    conversation.current ??= new BuilderConversation({
      api: givenApi ?? createBuilderApi({ apiKey: key ?? '', mode: readMode() }),
      session: new BuilderSession({
        search,
        client,
        support,
        yieldNow: () => new Promise((resolve) => setTimeout(resolve, 0)),
      }),
      savedNames: async () => (await env.decks.list()).map((deck) => deck.name),
      price: (usage) => callCostUsd(usage.model, usage),
    });
    await conversation.current.send(message, { line: add, deck: onDeck, cost: setCost });
    setRunning(false);
  };

  const started = lines.length > 0;
  return (
    <section className="imp-section imp-build" aria-labelledby="imp-build-h">
      <h2 id="imp-build-h">Build a deck with Claude</h2>
      <p className="imp-note">
        Say what you want: a commander or colors, a theme, a power level, cards to include or avoid.
        Claude picks the cards; the game checks every one and fills the deck only with cards it can
        play. The deck is imported and saved below, and you can ask for changes.
      </p>
      {started && (
        <ol className="imp-build-log" aria-live="polite">
          {lines.map((line, i) => (
            // The log only grows, so the index is a stable key.
            // biome-ignore lint/suspicious/noArrayIndexKey: append-only list
            <li key={i} className={`imp-build-${line.kind}`}>
              {line.kind === 'you' ? <strong>You: </strong> : null}
              {line.kind === 'claude' ? <ClaudeReply text={line.text} /> : line.text}
            </li>
          ))}
          {running && <li className="imp-build-step">Claude is working…</li>}
        </ol>
      )}
      <label className="imp-field">
        <span>{started ? 'Ask for a change' : 'Describe your deck'}</span>
        <textarea
          className="scr-input imp-textarea"
          rows={started ? 3 : 5}
          value={draft}
          placeholder={started ? 'Fewer counterspells, and add Sol Ring.' : EXAMPLE}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send();
          }}
        />
      </label>
      <div className="imp-buttons">
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          disabled={running || draft.trim() === ''}
          onClick={() => void send()}
        >
          {running ? 'Building…' : started ? 'Send' : 'Build my deck'}
        </button>
        {cost > 0 && (
          <span className="scr-help" data-testid="build-cost">
            Cost so far: about ${cost.toFixed(2)}
          </span>
        )}
      </div>
    </section>
  );
}
