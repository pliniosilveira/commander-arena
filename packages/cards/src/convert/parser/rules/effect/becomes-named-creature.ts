/**
 * "Target nontoken creature becomes a 6/6 legendary Horror creature named Fenric and loses all abilities." (The Curse of Fenric; CR 205.1a, 205.4a, 612.8, 613.1d, 613.4b): the
 * creature's card types and creature types are replaced, it is legendary, takes the name and base power and toughness, and loses its abilities, with no end. Lowered in
 * `lower/becomes-named.ts`.
 */
import { pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.becomes-named-creature';

export const EFFECT_BECOMES_NAMED_CREATURE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['target'],
  cites: [
    'CR 205.1a (Card Types)',
    'CR 205.4a (Supertypes)',
    'CR 612.8 (Text-Changing Effects)',
    'CR 613.1d (Interaction of Continuous Effects)',
  ],
  examples: [
    'target nontoken creature becomes a 6/6 legendary Horror creature named Fenric and loses all abilities',
  ],
  rejects: [
    'target nontoken creature becomes a 6/6 legendary Horror creature named Fenric',
    'target creature becomes a 6/6 legendary Horror creature named Fenric and loses all abilities until end of turn',
    'target creature becomes a Horror creature and loses all abilities',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      sequence(
        family<IrNoun>('noun'),
        pattern(
          / becomes a (\d+)\/(\d+) (legendary )?([A-Z][a-z]+) creature named ([A-Z][\p{L}'’-]*) and loses all abilities(?=\.|$)/u,
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const [objects, m] = r.value.value;
    const number = (value: number) => ({
      kind: 'number' as const,
      value,
      span: r.value.span,
      rule: ID,
    });
    const word = (name: string) => ({ kind: 'name' as const, name, span: r.value.span, rule: ID });
    const clause = makeClause(
      ID,
      'becomesNamedCreature',
      {
        objects,
        power: number(Number(m[1])),
        toughness: number(Number(m[2])),
        subtype: word(m[4] ?? ''),
        called: word(m[5] ?? ''),
        ...(m[3] === undefined ? {} : { legendary: word('legendary') }),
      },
      r.value.span,
    );
    return { ok: true, value: [clause], pos: r.pos };
  },
});

export const BECOMES_NAMED_CREATURE_EFFECT_RULES = [EFFECT_BECOMES_NAMED_CREATURE];
