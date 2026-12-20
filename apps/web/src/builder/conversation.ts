/**
 * One "Build a deck with Claude" conversation (issue 1174): the history, the running cost and the deck's name. The panel
 * (`ui/import/BuildPanel.tsx`) only draws what this reports.
 *
 * Every `finish` saves the deck, so the deck keeps the name of its first `finish` for the whole conversation: a change
 * that Claude renames would otherwise leave a second copy in "My decks". That first name never takes over a deck the
 * player already saved: a taken name gets " (2)", " (3)", ...
 */
import { type BuilderApi, type BuilderUsage, type HistoryMessage, runTurn } from './agent';
import type { BuilderSession } from './session';

export type ConversationLine =
  | { readonly kind: 'you'; readonly text: string }
  | { readonly kind: 'claude'; readonly text: string }
  | { readonly kind: 'step'; readonly text: string }
  | { readonly kind: 'problem'; readonly text: string };

export interface ConversationDeps {
  readonly api: BuilderApi;
  readonly session: BuilderSession;
  /** The names of the decks already saved, read at the first `finish`. */
  readonly savedNames: () => Promise<readonly string[]>;
  /** The price of one call, in US dollars. */
  readonly price: (usage: BuilderUsage) => number;
}

export interface ConversationHandlers {
  readonly line: (line: ConversationLine) => void;
  /** A finished deck, to import and save. */
  readonly deck: (name: string, text: string) => void;
  readonly cost: (totalUsd: number) => void;
}

/** `name`, or the first of "name (2)", "name (3)", ... that no saved deck has. */
export function freeName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()));
  const base = name.trim() === '' ? 'Claude deck' : name.trim();
  if (!used.has(base.toLowerCase())) return base;
  let n = 2;
  while (used.has(`${base} (${n})`.toLowerCase())) n += 1;
  return `${base} (${n})`;
}

export class BuilderConversation {
  private readonly history: HistoryMessage[] = [];
  private deckName: string | null = null;
  private total = 0;

  constructor(private readonly deps: ConversationDeps) {}

  /** The name the deck is saved under, once Claude finished it the first time. */
  get name(): string | null {
    return this.deckName;
  }

  async send(message: string, on: ConversationHandlers): Promise<void> {
    on.line({ kind: 'you', text: message });
    // Finished decks wait until the turn ends, so the first name is settled (it reads the saved decks) before any save.
    const finished: { name: string; text: string }[] = [];
    try {
      const result = await runTurn({
        api: this.deps.api,
        session: this.deps.session,
        history: this.history,
        message,
        onEvent: (event) => {
          if (event.kind === 'step') on.line({ kind: 'step', text: event.text });
          else if (event.kind === 'reply') on.line({ kind: 'claude', text: event.text });
          else finished.push(event.deck);
        },
        onUsage: (usage) => {
          this.total += this.deps.price(usage);
          on.cost(this.total);
        },
      });
      if (result.problem !== null) on.line({ kind: 'problem', text: result.problem });
    } catch (e) {
      on.line({
        kind: 'problem',
        text: `Claude could not answer: ${e instanceof Error ? e.message : String(e)}`,
      });
    }
    const last = finished[finished.length - 1];
    if (last === undefined) return;
    this.deckName ??= freeName(last.name, await this.deps.savedNames());
    on.deck(this.deckName, last.text);
  }
}
