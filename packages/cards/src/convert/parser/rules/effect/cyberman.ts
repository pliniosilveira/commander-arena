/**
 * Effects that turn or put a permanent face down as a 2/2 Cyberman artifact creature (CR 708.2, 708.3), with the sentence that says so, and the mill that exiles a graveyard
 * for the saga chapter that returns it. The lowerings are in `lower/cyberman.ts`.
 */
import { map, type Parser, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const WORDS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
const ONE = /\. it['’]s a 2\/2 cyberman artifact creature/i;
const MANY = /\. they['’]re 2\/2 cyberman artifact creatures/i;
const FACE_DOWN = /onto the battlefield face down under your control/i;

/** "that player" before "'s": the noun family leaves a possessive unread, so the pronoun is written here and bound like any other. */
const thatPlayer: Parser<IrNoun> = (ctx, pos) => {
  const r = pattern(/that player(?=['’]s)/i)(ctx, pos);
  if (!r.ok) return r;
  const noun: IrNoun = {
    kind: 'noun',
    det: 'anaphor',
    filter: { raw: 'that player' },
    upTo: false,
    plural: false,
    other: false,
    span: { start: pos, end: r.pos },
    rule: 'noun.that-player',
  };
  return { ok: true, value: noun, pos: r.pos };
};

/** A rule that reads one clause, whose verb and arguments `build` gives. */
function rule(
  id: string,
  leading: string,
  verb: string,
  parser: Parser<Record<string, IrNoun | { kind: 'number'; value: number }>>,
  examples: readonly string[],
  rejects: readonly string[],
) {
  return defineRule<Clauses>({
    id,
    family: 'effect',
    leading: [leading],
    cites: [
      'CR 708.2 (Face-Down Spells and Permanents)',
      'CR 708.3 (Face-Down Spells and Permanents)',
    ],
    examples,
    rejects,
    parse: (ctx, pos) => {
      const r = parser(ctx, pos);
      if (!r.ok) return r;
      const span = { start: pos, end: r.pos };
      const args = Object.fromEntries(
        Object.entries(r.value).map(([name, value]) => [
          name,
          value.kind === 'number' ? { ...value, span, rule: id } : value,
        ]),
      );
      return { ok: true, value: [makeClause(id, verb, args, span)], pos: r.pos };
    },
  });
}

export const EFFECT_TURN_CYBERMAN = rule(
  'effect.turn-face-down-cyberman',
  'turn',
  'turnCyberman',
  map(
    sequence(pattern(/turn /i), family<IrNoun>('noun'), pattern(/ face down/i), pattern(ONE)),
    ([, objects]) => ({ objects }),
  ),
  ["turn target creature face down. It's a 2/2 Cyberman artifact creature"],
  [
    'turn target creature face down',
    "turn target creature face down. It's a 3/3 Cyberman artifact creature",
  ],
);

/** "Return it to the battlefield under your control face down and tapped. It's a 2/2 Cyberman artifact creature." (Missy). */
export const EFFECT_RETURN_CYBERMAN = rule(
  'effect.return-face-down-tapped-cyberman',
  'return',
  'returnCyberman',
  map(
    sequence(
      // The words that follow are looked at first, so that no other "return ..." is read as this one.
      pattern(/return (?=it to the battlefield under your control face down and tapped)/i),
      family<IrNoun>('noun', { only: ['noun.it'] }),
      pattern(/ to the battlefield under your control face down and tapped/i),
      pattern(ONE),
    ),
    ([, objects]) => ({ objects }),
  ),
  [
    "return it to the battlefield under your control face down and tapped. It's a 2/2 Cyberman artifact creature",
  ],
  [
    'return it to the battlefield under your control face down and tapped',
    "return it to the battlefield under your control face down. It's a 2/2 Cyberman artifact creature",
  ],
);

export const EFFECT_PUT_TOP_CYBERMEN = rule(
  'effect.put-top-face-down-cyberman',
  'put',
  'putTopCybermen',
  map(
    sequence(
      pattern(/put the top (one|two|three|four|five) cards? of /i),
      thatPlayer,
      pattern(/['’]s library /i),
      pattern(FACE_DOWN),
      pattern(MANY),
    ),
    ([count, who]) => ({
      who,
      count: { kind: 'number' as const, value: WORDS[(count[1] ?? '').toLowerCase()] ?? 0 },
    }),
  ),
  [
    "put the top two cards of that player's library onto the battlefield face down under your control. They're 2/2 Cyberman artifact creatures",
  ],
  [
    "put the top two cards of that player's library onto the battlefield face down under your control",
  ],
);

export const EFFECT_PUT_MILLED_CYBERMEN = rule(
  'effect.put-milled-face-down-cyberman',
  'put',
  'putMilledCybermen',
  map(
    sequence(
      pattern(/put all creature cards milled this way /i),
      pattern(FACE_DOWN),
      pattern(MANY),
    ),
    () => ({}),
  ),
  [
    "put all creature cards milled this way onto the battlefield face down under your control. They're 2/2 Cyberman artifact creatures",
  ],
  ['put all creature cards milled this way onto the battlefield face down under your control'],
);

export const EFFECT_PUT_EXILED_CYBERMEN = rule(
  'effect.put-exiled-face-down-cyberman',
  'put',
  'putExiledCybermen',
  map(
    sequence(pattern(/put all creature cards exiled with ~ /i), pattern(FACE_DOWN), pattern(MANY)),
    () => ({}),
  ),
  [
    "put all creature cards exiled with ~ onto the battlefield face down under your control. They're 2/2 Cyberman artifact creatures",
  ],
  ['put all creature cards exiled with ~ onto the battlefield face down under your control'],
);

export const EFFECT_MILL_EXILE_GRAVEYARD = rule(
  'effect.mill-then-exile-graveyard',
  'target',
  'millExileGraveyard',
  map(
    sequence(
      family<IrNoun>('noun'),
      pattern(/ mills (one|two|three|four|five) cards?, then exiles their graveyard/i),
    ),
    ([who, count]) => ({
      who,
      count: { kind: 'number' as const, value: WORDS[(count[1] ?? '').toLowerCase()] ?? 0 },
    }),
  ),
  ['target player mills two cards, then exiles their graveyard'],
  ['target player mills two cards, then exiles your graveyard'],
);

export const CYBERMAN_EFFECT_RULES = [
  EFFECT_TURN_CYBERMAN,
  EFFECT_RETURN_CYBERMAN,
  EFFECT_PUT_TOP_CYBERMEN,
  EFFECT_PUT_MILLED_CYBERMEN,
  EFFECT_PUT_EXILED_CYBERMEN,
  EFFECT_MILL_EXILE_GRAVEYARD,
];
