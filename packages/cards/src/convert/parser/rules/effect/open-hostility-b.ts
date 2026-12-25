/**
 * Effect rules of the Open Hostility deck (issue 225), group b.
 */
import { fail, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.exile-targets-controllers-reveal-until';

const REPLACE =
  /\. for each of those creatures, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then shuffles the rest into their library(?![\p{L}\p{N}'’])/iu;

/**
 * `effect.exile-targets-controllers-reveal-until`: "exile two target creatures. For each of those creatures, its controller reveals cards from the top of their library until they reveal a
 * creature card, puts that card onto the battlefield, then shuffles the rest into their library" (Divergent Transformations; CR 701.13, 701.20a, 701.24, 101.4). The two sentences are one
 * instruction (`segment.ts`). The engine's `exileThenControllersRevealUntil`. Not read: one target or "up to" targets, a permanent that is not a creature, another kind of card found,
 * another zone for the card or the rest, more after it.
 */
export const EFFECT_EXILE_TARGETS_CONTROLLERS_REVEAL_UNTIL = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['exile'],
  cites: [
    'CR 701.13a (Exile)',
    'CR 701.20a (Reveal)',
    'CR 701.24a (Shuffle)',
    'CR 101.4 (The Magic Golden Rules)',
  ],
  examples: [
    'exile two target creatures. For each of those creatures, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then shuffles the rest into their library',
  ],
  rejects: [
    'exile target creature. For each of those creatures, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then shuffles the rest into their library',
    'exile up to two target creatures. For each of those creatures, its controller reveals cards from the top of their library until they reveal a creature card, puts that card onto the battlefield, then shuffles the rest into their library',
    'exile two target artifacts. For each of those artifacts, its controller reveals cards from the top of their library until they reveal an artifact card, puts that card onto the battlefield, then shuffles the rest into their library',
    'exile two target creatures. For each of those creatures, its controller reveals cards from the top of their library until they reveal a land card, puts that card onto the battlefield, then shuffles the rest into their library',
    'exile two target creatures. For each of those creatures, its controller reveals cards from the top of their library until they reveal a creature card, puts that card into their hand, then shuffles the rest into their library',
    'exile two target creatures',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      pattern(/exile /iu),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      pattern(REPLACE),
    )(ctx, pos);
    if (!r.ok) return r;
    const objects = r.value[1];
    if (objects.det !== 'target' || !objects.plural || objects.upTo) return fail(ctx, pos);
    const types = objects.filter.types;
    if (types === undefined || types.length !== 1 || types[0] !== 'creature') return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(ID, 'exileThenControllersRevealUntil', { objects }, span)],
      pos: r.pos,
    };
  },
});

export const OPEN_HOSTILITY_B_EFFECT_RULES = [EFFECT_EXILE_TARGETS_CONTROLLERS_REVEAL_UNTIL];
