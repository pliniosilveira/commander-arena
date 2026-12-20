/**
 * The deck builder's tools (issue 1174): their JSON schemas for the Messages API, and the dispatcher that checks a tool
 * call's input and runs it on the session. A call with a bad input gets an error result Claude can read and correct;
 * nothing here throws to the loop.
 */
import type { DeckTargets } from '@commander-arena/cards';
import type { BuilderSession, BuildRequest } from './session';

const names = (description: string) => ({
  type: 'array',
  items: { type: 'string' },
  description,
});

export const TOOLS = [
  {
    name: 'search_cards',
    description:
      "Search cards with Scryfall's search syntax (o:, t:, mv<=, kw:, is:commander, ...). Results are most popular in Commander first, and only cards inside the commander's color identity and legal in Commander (before a commander is chosen: any colors). Each result says whether the game supports it; only supported cards can go in the deck. Use it to find commanders and the cards of the deck's theme.",
    input_schema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'A Scryfall query, e.g. "o:sacrifice t:creature mv<=3".',
        },
        page: { type: 'integer', minimum: 1, description: 'Result page, 1 by default.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'card_details',
    description:
      'The rules text, roles and support of cards by exact name; for an unsupported card, the text the game cannot play. Use it before relying on a card you are unsure about.',
    input_schema: {
      type: 'object',
      properties: { names: names('Exact card names, at most 30.') },
      required: ['names'],
    },
  },
  {
    name: 'build_deck',
    description:
      'Build the whole 100-card deck. Your picks go in first (best first); the game fills the rest with the most popular supported cards for the jobs every deck needs (ramp, card draw, removal, board wipes), then lands. Returns the deck, addedByGame (the cards the game chose, which you should review) and a report: legality, unsupported cards with replacements, jobs below target with candidates, the average mana value, the Game Changers and the tutors. Call it again with changed picks or targets as often as needed; every call replaces the deck.',
    input_schema: {
      type: 'object',
      properties: {
        commanders: names('The commander, or two that can be partners.'),
        picks: names(
          'The cards that make this deck what the player asked for, best first: theme, synergy, favorites. Up to about 60; the rest is filled for you.',
        ),
        must_include: names('Cards the player said must be in the deck.'),
        exclude: names('Cards that must not be in the deck.'),
        targets: {
          type: 'object',
          description:
            'Overrides of the deck shape. Defaults: 36 lands, 10 ramp, 10 draw, 8 removal (counterspells count), 2 wipes, no Game Changer or tutor cap. The game may hold a deck to lower caps than you ask for.',
          properties: {
            lands: { type: 'integer', minimum: 28, maximum: 45 },
            ramp: { type: 'integer', minimum: 0, maximum: 25 },
            draw: { type: 'integer', minimum: 0, maximum: 25 },
            removal: { type: 'integer', minimum: 0, maximum: 25 },
            wipe: { type: 'integer', minimum: 0, maximum: 8 },
            max_game_changers: {
              type: ['integer', 'null'],
              minimum: 0,
              description:
                'At most this many Game Changers: the main power-level knob (null: no cap).',
            },
            max_tutors: {
              type: ['integer', 'null'],
              minimum: 0,
              description:
                'At most this many tutors (cards that search the library for a nonland card; null: no cap).',
            },
          },
        },
      },
      required: ['commanders'],
    },
  },
  {
    name: 'swap_cards',
    description:
      'Change the current deck: take cards out (they stay out) and put others in. The rest of the deck is rebuilt the same way, and a new report comes back.',
    input_schema: {
      type: 'object',
      properties: { remove: names('Cards to take out.'), add: names('Cards to put in.') },
      required: ['remove', 'add'],
    },
  },
  {
    name: 'finish',
    description:
      'Hand the current deck to the player, with a name for it. Call it when the report says the deck is ready, or when it is as close as the supported cards allow (then say what is missing in your reply).',
    input_schema: {
      type: 'object',
      properties: { deck_name: { type: 'string', description: 'A short name for the deck.' } },
      required: ['deck_name'],
    },
  },
] as const;

export type ToolName = (typeof TOOLS)[number]['name'];

/** What a finished build hands to the page. */
export interface Finished {
  readonly name: string;
  readonly text: string;
}

export interface ToolOutcome {
  /** The JSON Claude reads. */
  readonly content: string;
  readonly isError: boolean;
  /** Set by `finish`. */
  readonly finished?: Finished;
}

type Input = Record<string, unknown>;

function stringList(input: Input, key: string, max = 120): string[] | null {
  const value = input[key];
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) return null;
  return (value as string[])
    .map((v) => v.trim())
    .filter((v) => v !== '')
    .slice(0, max);
}

function integer(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
    ? value
    : undefined;
}

export function targetsOf(value: unknown): Partial<DeckTargets> | null {
  if (value === undefined) return {};
  if (typeof value !== 'object' || value === null) return null;
  const t = value as Input;
  const out: { -readonly [K in keyof DeckTargets]?: DeckTargets[K] } = {};
  const lands = integer(t.lands, 28, 45);
  const ramp = integer(t.ramp, 0, 25);
  const draw = integer(t.draw, 0, 25);
  const removal = integer(t.removal, 0, 25);
  const wipe = integer(t.wipe, 0, 8);
  if (lands !== undefined) out.lands = lands;
  if (ramp !== undefined) out.ramp = ramp;
  if (draw !== undefined) out.draw = draw;
  if (removal !== undefined) out.removal = removal;
  if (wipe !== undefined) out.wipe = wipe;
  if (t.max_game_changers === null) out.maxGameChangers = null;
  else {
    const cap = integer(t.max_game_changers, 0, 100);
    if (cap !== undefined) out.maxGameChangers = cap;
  }
  if (t.max_tutors === null) out.maxTutors = null;
  else {
    const cap = integer(t.max_tutors, 0, 100);
    if (cap !== undefined) out.maxTutors = cap;
  }
  return out;
}

const error = (message: string): ToolOutcome => ({
  content: JSON.stringify({ error: message }),
  isError: true,
});

const ok = (value: unknown): ToolOutcome => {
  const isError = typeof value === 'object' && value !== null && 'error' in value;
  return { content: JSON.stringify(value), isError };
};

/** Runs one tool call. Never throws: a failure becomes an error result. */
export async function runTool(
  session: BuilderSession,
  name: string,
  raw: unknown,
): Promise<ToolOutcome> {
  const input: Input = typeof raw === 'object' && raw !== null ? (raw as Input) : {};
  try {
    switch (name) {
      case 'search_cards': {
        if (typeof input.query !== 'string') return error('query must be a string');
        const page = integer(input.page, 1, 50) ?? 1;
        return ok(await session.searchCards(input.query, page));
      }
      case 'card_details': {
        const list = stringList(input, 'names', 30);
        if (list === null || list.length === 0) return error('names must be a list of card names');
        return ok(await session.cardDetails(list));
      }
      case 'build_deck': {
        const commanders = stringList(input, 'commanders', 2);
        const picks = stringList(input, 'picks');
        const mustInclude = stringList(input, 'must_include');
        const exclude = stringList(input, 'exclude');
        const targets = targetsOf(input.targets);
        if (commanders === null || picks === null || mustInclude === null || exclude === null) {
          return error('commanders, picks, must_include and exclude must be lists of card names');
        }
        if (targets === null) return error('targets must be an object');
        const request: BuildRequest = { commanders, picks, mustInclude, exclude, targets };
        return ok(await session.buildDeck(request));
      }
      case 'swap_cards': {
        const remove = stringList(input, 'remove');
        const add = stringList(input, 'add');
        if (remove === null || add === null)
          return error('remove and add must be lists of card names');
        return ok(await session.swapCards(remove, add));
      }
      case 'finish': {
        const deckName =
          typeof input.deck_name === 'string' ? input.deck_name.trim().slice(0, 80) : '';
        const text = session.decklistText();
        if (text === null) return error('build a deck first');
        const name = deckName === '' ? (session.current?.commanders[0] ?? 'Claude deck') : deckName;
        return {
          content: JSON.stringify({ ok: true, shown: 'The deck is now on the player’s screen.' }),
          isError: false,
          finished: { name, text },
        };
      }
      default:
        return error(`unknown tool ${name}`);
    }
  } catch (e) {
    return error(e instanceof Error ? e.message : String(e));
  }
}
