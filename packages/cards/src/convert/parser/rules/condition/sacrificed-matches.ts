/**
 * Condition of a spell whose additional cost sacrificed a permanent (Nasty End): "the sacrificed creature was legendary" (CR 118.8, 601.2b, 701.21a, 608.2h, 113.7a). What the
 * spell sacrificed is read as it last was on the battlefield (last-known information), against a description of what it is. The engine's `sacrificedAsCostMatches`.
 */
import { choice, map, pattern, sequence } from '../../combinators';
import type { IrCondition, IrFilter } from '../../ir/types';
import { type FilterParts, NO_PARTS, toFilter, withoutZone } from '../noun/phrases';
import { defineRule } from '../registry';
import { WHAT_IT_IS } from './recursion';

const ID = 'condition.sacrificed-permanent-matches';

/** The kinds of permanent a cost can sacrifice, as the text names the one it sacrificed. */
/** What may follow the description: not the start of a longer condition. */
const END = /(?=[,.]|$)/u;

const KINDS = 'creature|permanent|artifact|land|enchantment';

/**
 * `condition.sacrificed-permanent-matches`: "the sacrificed creature was legendary", "the sacrificed creature was a Zombie", "the sacrificed artifact wasn't a creature". The noun is the
 * kind of permanent the cost sacrificed (a kind other than "permanent" is part of what it must have been); what follows "was" is a description with no zone, controller or owner.
 * Not read: the plural, "a sacrificed creature", "the creature sacrificed", "was not", a bare noun with nothing after "was".
 */
export const CONDITION_SACRIFICED_PERMANENT_MATCHES = defineRule<IrCondition>({
  id: ID,
  family: 'condition',
  leading: ['the'],
  cites: [
    'CR 118.8 (Additional Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 701.21a (Sacrifice)',
    'CR 608.2h (Resolving Spells and Abilities)',
    'CR 113.7a (Source of an Ability)',
  ],
  examples: [
    'the sacrificed creature was legendary',
    'the sacrificed creature was a Zombie',
    'the sacrificed creature was a legendary creature',
    'the sacrificed permanent was nonlegendary',
    'the sacrificed artifact was a creature',
    "the sacrificed creature wasn't legendary",
    'the sacrificed creature wasn’t a Zombie',
  ],
  rejects: [
    'the sacrificed creature was',
    'the sacrificed creature was a',
    'the sacrificed creature was not legendary',
    'the sacrificed creatures were legendary',
    'a sacrificed creature was legendary',
    'the creature sacrificed was legendary',
    'the sacrificed creature is legendary',
    'the sacrificed card was legendary',
    'the sacrificed creature was legendary and',
    'the sacrificed creature was legendary or',
  ],
  parse: (ctx, pos) => {
    const lead = pattern(new RegExp(`the sacrificed (?:${KINDS}) (was|wasn['’]t) `, 'iu'))(
      ctx,
      pos,
    );
    if (!lead.ok) return lead;
    const negated = /^wasn/iu.test(lead.value[1] ?? '');
    // "was a Zombie", "was a legendary creature": a noun phrase; "was legendary": modifiers alone.
    const noun = map(sequence(pattern(/(?:a|an) /iu), WHAT_IT_IS), ([, filter]) => filter);
    // "was legendary": a supertype alone (CR 205.4), which the modifiers of a noun phrase cannot say without a noun after them.
    const adjectives = map(pattern(/(non)?(legendary|basic|snow)(?=[,.]|$)/iu), (m): IrFilter => {
      const supertype = (m[2] ?? '').toLowerCase();
      const parts: FilterParts =
        m[1] === undefined
          ? { ...NO_PARTS, supertypes: [supertype] }
          : { ...NO_PARTS, notSupertypes: [supertype] };
      return withoutZone(toFilter('battlefield', parts, m[0]));
    });
    const described = sequence(choice(noun, adjectives), pattern(END))(ctx, lead.pos);
    if (!described.ok) return described;
    const [filter] = described.value;
    const span = { start: pos, end: described.pos };
    const matches: IrCondition = {
      kind: 'condition',
      test: { kind: 'sacrificedAsCostMatches', filter },
      span,
      rule: ID,
    };
    return {
      ok: true,
      value: negated
        ? { kind: 'condition', test: { kind: 'not', term: matches }, span, rule: ID }
        : matches,
      pos: described.pos,
    };
  },
});

export const SACRIFICED_MATCHES_CONDITION_RULES = [CONDITION_SACRIFICED_PERMANENT_MATCHES];
