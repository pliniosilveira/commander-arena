/**
 * Trigger rule of the Fortification "Whenever fortified land is tapped for mana, put a +1/+1 counter on target creature you control." (CR 106.12, 603.2, 301.6):
 * `trigger.fortified-tapped-for-mana`.
 */
import { fail, literal, map, pattern, sequence } from '../../combinators';
import type { IrTrigger } from '../../ir/types';
import { permanentPhrase, withoutZone } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { makeNoun } from './subjects';

const ID = 'trigger.fortified-tapped-for-mana';

/**
 * `trigger.fortified-tapped-for-mana`: "fortified land is tapped for mana" (CR 106.12: to tap a permanent for mana is to activate a mana ability of it with {T} in its cost; CR 603.2: an
 * ability that triggers when it happens, which uses the stack when it adds no mana, CR 605.1b). The land is the permanent the Fortification is attached to, tapped by whoever controls
 * it (a player). Not read: another permanent type than one word ("fortified creature"), "for {G}" (a type of mana), "this land", "a land", "fortified lands", "you tap fortified land".
 */
export const TRIGGER_FORTIFIED_TAPPED_FOR_MANA = defineRule<IrTrigger>({
  id: ID,
  family: 'trigger',
  leading: ['fortified'],
  cites: ['CR 106.12 (Mana)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['fortified land is tapped for mana', 'fortified Forest is tapped for mana'],
  rejects: [
    'fortified creature is tapped for mana',
    'fortified land is tapped for {G}',
    'fortified land is tapped',
    'fortified lands are tapped for mana',
    'fortified land taps for mana',
    'a land is tapped for mana',
    'you tap fortified land for mana',
    'fortified land is tapped for mana and',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      literal('fortified '),
      spanned(map(permanentPhrase(false, 'all'), withoutZone)),
      pattern(/ is tapped for mana(?![\p{L}\p{N}'’])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    const [, kind] = r.value;
    // Only a land (or a land type): the permanent type a Fortification is attached to.
    if (!kind.value.types?.includes('land') && !kind.value.subtypes?.length) return fail(ctx, pos);
    return {
      ok: true,
      value: {
        kind: 'trigger',
        event: 'tapsForMana',
        actor: makeNoun(ID, kind.span, 'eachPlayer', { raw: 'a player' }),
        subject: makeNoun(ID, kind.span, 'a', kind.value),
        fortifiedTapped: true,
        args: {},
        span: { start: pos, end: r.pos },
        rule: ID,
      },
      pos: r.pos,
    };
  },
});

export const FORTIFIED_MANA_TRIGGER_RULES = [TRIGGER_FORTIFIED_TAPPED_FOR_MANA].map(quietly);
