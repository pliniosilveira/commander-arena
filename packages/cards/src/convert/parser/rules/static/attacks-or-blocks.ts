/**
 * Static rule of the permanent that must fight each combat (Khârn the Betrayer): "~ attacks or blocks each combat if able."
 */
import { literal, sequence } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

/**
 * `static.self-attacks-or-blocks-each-combat`: "~ attacks or blocks each combat if able." (Khârn the Betrayer; CR 508.1d, 509.1b): the two requirements of the permanent itself, to
 * attack each combat if able (the engine's restriction `attacksEachCombat`) and to block each combat if able (`mustBlock`). Not read: another subject, one of the two alone
 * (`static.self` reads "attacks each combat if able"), another word in place of "each combat", a part left out, a trailing word.
 */
export const STATIC_SELF_ATTACKS_OR_BLOCKS_EACH_COMBAT = defineRule<IrStatic>({
  id: 'static.self-attacks-or-blocks-each-combat',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 508.1d (Declare Attackers Step)',
    'CR 509.1b (Declare Blockers Step)',
    'CR 604.1 (Handling Static Abilities)',
  ],
  examples: ['~ attacks or blocks each combat if able.'],
  rejects: [
    '~ attacks or blocks each combat if able',
    '~ attacks or blocks each turn if able.',
    '~ attacks or blocks if able.',
    '~ attacks and blocks each combat if able.',
    '~ attack or block each combat if able.',
    '~ blocks or attacks each combat if able.',
    '~ attacks or blocks each combat if able. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'static.self-attacks-or-blocks-each-combat';
    const r = sequence(
      spanned(literal('~')),
      literal(' attacks or blocks each combat if able'),
      literal('.'),
    )(ctx, pos);
    if (!r.ok) return r;
    const [self] = r.value;
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('self', '~', self.span, id),
        [
          { kind: 'restriction', restriction: 'attacksEachCombat' },
          { kind: 'restriction', restriction: 'mustBlock' },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const ATTACKS_OR_BLOCKS_STATIC_RULES = [quietly(STATIC_SELF_ATTACKS_OR_BLOCKS_EACH_COMBAT)];
