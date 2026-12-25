/**
 * The repeated search of Firemind's Foresight: "Search your library for an instant card with mana value 3, reveal it, and put it into your hand. Then repeat this process for instant cards
 * with mana values 2 and 1. Then shuffle." (CR 701.23, 701.24, 608.2c). Read as three searches of one card each and one shuffle, in that order; the sentences are one instruction, kept
 * together by `segment.ts`. The clauses are those of `effect.search`, so the lowering is the search's and the shuffle's.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrClause, IrFlag, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import type { Clauses } from './operands';

const RULE = 'effect.search-repeat-mana-values';

/**
 * `effect.search-repeat-mana-values`: each search finds at most one card of the type with exactly that mana value (the first one said, then the two of the repeated process), reveals it and
 * puts it into the hand; the library is shuffled once, after the last. Not read: another type for the repeats, one repeated value or three, "or less", another destination.
 */
export const EFFECT_SEARCH_REPEAT_MANA_VALUES = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['search'],
  cites: [
    'CR 701.23 (Search)',
    'CR 701.23b (Search)',
    'CR 701.24 (Shuffle)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'search your library for an instant card with mana value 3, reveal it, and put it into your hand. then repeat this process for instant cards with mana values 2 and 1. then shuffle',
    'search your library for a creature card with mana value 5, reveal it, and put it into your hand. then repeat this process for creature cards with mana values 4 and 3. then shuffle',
  ],
  rejects: [
    'search your library for an instant card with mana value 3, reveal it, and put it into your hand. then shuffle',
    'search your library for an instant card with mana value 3, reveal it, and put it into your hand. then repeat this process for sorcery cards with mana values 2 and 1. then shuffle',
    'search your library for an instant card with mana value 3, reveal it, and put it into your hand. then repeat this process for instant cards with mana value 2. then shuffle',
    'search your library for an instant card with mana value 3, reveal it, and put it into your hand. then repeat this process for instant cards with mana values 2 and 1',
    'search your library for an instant card with mana value 3 or less, reveal it, and put it into your hand. then repeat this process for instant cards with mana values 2 and 1. then shuffle',
    'search your library for an instant card with mana value 3, reveal it, and put it onto the battlefield. then repeat this process for instant cards with mana values 2 and 1. then shuffle',
  ],
  parse: (ctx, pos) => {
    const head = literal('search your library for ')(ctx, pos);
    if (!head.ok) return head;
    const noun = family<IrNoun>('noun', { only: ['noun.library-card-mana-value-n'] })(
      ctx,
      head.pos,
    );
    if (!noun.ok) return noun;
    const rest = sequence(
      literal(', reveal it, and put it into your hand. then repeat this process for '),
      pattern(
        /(instant|sorcery|creature|artifact|enchantment) cards with mana values (\d+) and (\d+)/iu,
      ),
      literal('. then shuffle'),
    )(ctx, noun.pos);
    if (!rest.ok) return rest;
    const [, words] = rest.value;
    const first = noun.value;
    const type = (words[1] ?? '').toLowerCase();
    const types = first.filter.types ?? [];
    if (types.length !== 1 || types[0] !== type) return fail(ctx, pos);
    const span = { start: pos, end: rest.pos };
    const flag = (value: boolean): IrFlag => ({ kind: 'flag', value, span, rule: RULE });
    // Each search has a noun of its own, with its own span: the passes after this one tell nouns apart by it.
    const searchFor = (value: number, index: number): IrClause => ({
      kind: 'clause',
      verb: 'search',
      args: {
        cards: {
          ...first,
          span: { start: first.span.start + index, end: first.span.end },
          filter: { ...first.filter, manaValue: { cmp: 'equal', value } },
        },
        destinations: {
          kind: 'destinations',
          items: [{ kind: 'zoneSpec', zone: 'hand', whose: 'you', count: 1, span, rule: RULE }],
          span,
          rule: RULE,
        },
        reveal: flag(true),
        shuffle: flag(false),
      },
      optional: false,
      span,
      rule: RULE,
    });
    const shuffle: IrClause = {
      kind: 'clause',
      verb: 'shuffle',
      args: {
        player: {
          kind: 'noun',
          det: 'you',
          filter: { raw: 'you' },
          upTo: false,
          plural: false,
          other: false,
          span,
          rule: RULE,
        },
      },
      optional: false,
      span,
      rule: RULE,
    };
    const values = [first.filter.manaValue?.value, Number(words[2]), Number(words[3])];
    const searches = values.flatMap((v, i) => (v === undefined ? [] : [searchFor(v, i)]));
    return { ok: true, value: [...searches, shuffle], pos: rest.pos };
  },
});

export const SEARCH_REPEAT_EFFECT_RULES = [EFFECT_SEARCH_REPEAT_MANA_VALUES];
