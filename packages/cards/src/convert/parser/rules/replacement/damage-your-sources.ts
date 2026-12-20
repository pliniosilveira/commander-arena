/**
 * Replacement rule of the damage of "a source you control" (CR 614.1a, 120.3, 616.1, 701.10g): "If a source you control would deal damage to an opponent or a permanent an opponent controls,
 * it deals double that damage instead." (Twinflame Tyrant), "... to a permanent or player, it deals triple that damage to that permanent or player instead." (Fiery Emancipation), "... would deal
 * noncombat damage to an opponent or a permanent an opponent controls, it deals double that damage to that player or permanent instead." (Solphim, Mayhem Dominus) and "... it deals that much
 * damage plus 1 instead." (Tomik, Izzet Sparkmage), and "If another source you control would deal noncombat damage to a permanent or player, it deals that much damage plus 1 to that
 * permanent or player instead." (Tor Wauki the Younger). The source stays the source (CR 120.3); "noncombat" leaves combat damage alone (CR 120.2b).
 */
import { choice, fail, literal, map, satisfy, sequence } from '../../combinators';
import type { IrAbility, IrClause, IrFlag, IrNoun, Span } from '../../ir/types';
import { quantity } from '../amount/index';
import { defineRule, quietly, spanned } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.damage-your-sources';

type Change =
  | { readonly kind: 'times'; readonly factor: 2 | 3 }
  | { readonly kind: 'plus'; readonly amount: number; readonly span: Span };

/**
 * `replacement.damage-your-sources`: "if a source you control would deal [noncombat] damage to" one of two recipients, then the change:
 * - "a permanent or player": "it deals double|triple that damage [to that permanent or player] instead.": the engine's `damageDouble` (with `factor` 3 for triple) of the controller's sources,
 *   whatever the recipient. The long form with "double" and all damage is `replacement.damage-double`'s.
 * - "an opponent or a permanent an opponent controls": "it deals double|triple that damage [to that player or permanent] instead." (`damageDouble` with the opponents as recipients) or "it deals
 *   that much damage plus N instead." (`damageBonus`).
 * - "a permanent or player" with "it deals that much damage plus N [to that permanent or player] instead.": `damageBonus` with `anyRecipient`, the controller's own side included.
 * "another source you control" (the filter's `other`: not the permanent with the ability) is read with "plus N" to a permanent or player only.
 * Not read: a source of a color, type or another player (the older rules read those), "another source" with double or triple, "to an opponent" alone, "minus", "plus X", a
 * mismatched recipient in the tail ("to that permanent or player" after "an opponent ..."), and a missing period.
 */
export const REPLACEMENT_DAMAGE_YOUR_SOURCES = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 120.2b (Damage)',
    'CR 120.3 (Damage)',
    'CR 616.1 (Interaction of Replacement and/or Prevention Effects)',
    'CR 701.10g (Double)',
  ],
  examples: [
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals double that damage instead.',
    'If a source you control would deal damage to a permanent or player, it deals triple that damage to that permanent or player instead.',
    'If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals double that damage to that player or permanent instead.',
    'If a source you control would deal damage to a permanent or player, it deals triple that damage instead.',
    'If a source you control would deal noncombat damage to an opponent or a permanent an opponent controls, it deals that much damage plus 2 instead.',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    'If a source you control would deal damage to a permanent or player, it deals double that damage instead.',
    'If a source you control would deal noncombat damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    'If another source you control would deal noncombat damage to a permanent or player, it deals that much damage plus 1 to that permanent or player instead.',
    'If a source you control would deal damage to a permanent or player, it deals that much damage plus 2 instead.',
  ],
  rejects: [
    'If a source you control would deal damage to a permanent or player, it deals double that damage to that permanent or player instead.',
    'If a source you control would deal damage to a permanent or player, it deals triple that damage instead',
    'If a red source you control would deal damage to a permanent or player, it deals triple that damage instead.',
    'If another source you control would deal damage to a permanent or player, it deals triple that damage instead.',
    'If a source would deal damage to a permanent or player, it deals triple that damage instead.',
    'If a source you control would deal damage to an opponent, it deals double that damage to that player instead.',
    'If a source you control would deal combat damage to a permanent or player, it deals double that damage instead.',
    'If another source you control would deal noncombat damage to a permanent or player, it deals that much damage plus 1 to that player or permanent instead.',
    'If another source you control would deal noncombat damage to a permanent or player, it deals that much damage plus 1 to that permanent or player instead',
    'If another source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 1 instead.',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage minus 1 instead.',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus X instead.',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals that much damage plus 0 instead.',
    'If a source you control would deal damage to an opponent or a permanent an opponent controls, it deals double that damage to that permanent or player instead.',
    'If a source you control would deal damage to a permanent or player, it deals double that damage to that player or permanent instead.',
    'If a source you control would deal damage to a permanent or player, it deals quadruple that damage instead.',
    'If a source you control would deal damage to a permanent or player, it deals triple that damage instead. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const head = sequence(
      literal('if '),
      spanned(
        choice<boolean>(
          map(literal('a source you control'), () => false),
          map(literal('another source you control'), () => true),
        ),
      ),
      literal(' would deal '),
      choice<boolean>(
        map(literal('noncombat damage to '), () => true),
        map(literal('damage to '), () => false),
      ),
      choice<'opponents' | 'any'>(
        map(
          literal('an opponent or a permanent an opponent controls, '),
          () => 'opponents' as const,
        ),
        map(literal('a permanent or player, '), () => 'any' as const),
      ),
      literal('it deals '),
    )(ctx, pos);
    if (!head.ok) return head;
    const [, source, , noncombat, recipients] = head.value;
    const change = choice<Change>(
      map(
        sequence(
          choice<2 | 3>(
            map(literal('double'), () => 2 as const),
            map(literal('triple'), () => 3 as const),
          ),
          literal(' that damage'),
        ),
        ([factor]) => ({ kind: 'times', factor }),
      ),
      map(
        sequence(literal('that much damage plus '), spanned(satisfy(quantity, (n) => n >= 1))),
        ([, n]) => ({ kind: 'plus', amount: n.value, span: n.span }),
      ),
    )(ctx, head.pos);
    if (!change.ok) return change;
    // The long tail repeats the recipient, in the order the recipients were said in.
    const longTail =
      recipients === 'opponents' ? ' to that player or permanent' : ' to that permanent or player';
    const long = literal(longTail)(ctx, change.pos);
    const at = long.ok ? long.pos : change.pos;
    const end = literal(' instead.')(ctx, at);
    if (!end.ok) return end;
    const c = change.value;
    // "plus N" to the opponents' side is read without the long tail; to a permanent or player with or without it (`anyRecipient`).
    if (c.kind === 'plus' && recipients === 'opponents' && long.ok) return fail(ctx, pos);
    // "another source" is read with "plus N" to a permanent or player only (to the opponents' side it is `replacement.damage-bonus-another`'s).
    if (source.value && (c.kind !== 'plus' || recipients !== 'any')) return fail(ctx, pos);
    // "double" of all damage to a permanent or player, with the long tail, is `replacement.damage-double`'s.
    if (c.kind === 'times' && c.factor === 2 && recipients === 'any' && !noncombat && long.ok) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: end.pos };
    const flag = (value: boolean): IrFlag => ({ kind: 'flag', value, span, rule: ID });
    const sources: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: { raw: 'source', controller: 'you' },
      upTo: false,
      plural: false,
      other: source.value,
      span: source.span,
      rule: ID,
    };
    const event: IrClause =
      c.kind === 'plus'
        ? {
            kind: 'clause',
            verb: 'damageBonus',
            args: {
              sources,
              amount: { kind: 'number', value: c.amount, span: c.span },
              ...(noncombat ? { noncombatOnly: flag(true) } : {}),
              ...(recipients === 'any' ? { anyRecipient: flag(true) } : {}),
            },
            optional: false,
            span,
            rule: ID,
          }
        : {
            kind: 'clause',
            verb: 'damageDouble',
            args: {
              sources,
              ...(recipients === 'opponents' ? { toOpponents: flag(true) } : {}),
              ...(noncombat ? { noncombatOnly: flag(true) } : {}),
              ...(c.factor === 3 ? { triple: flag(true) } : {}),
            },
            optional: false,
            span,
            rule: ID,
          };
    return { ok: true, value: replacement(ID, span, event), pos: end.pos };
  },
});

export const DAMAGE_YOUR_SOURCES_REPLACEMENT_RULES = [REPLACEMENT_DAMAGE_YOUR_SOURCES].map(quietly);
