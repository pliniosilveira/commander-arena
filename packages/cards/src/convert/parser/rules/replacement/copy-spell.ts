/**
 * Replacement rule of the Maestros Massacre deck (Twinning Staff): "If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new
 * targets for the additional copy." CR 614.1a, 707.10, 707.10c: a replacement effect of the permanent that makes its controller's copying of a spell one copy more, which they may aim anew.
 */
import { literal } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

/**
 * `replacement.copy-spell-extra`: "If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the additional copy."
 * (CR 614.1a, 614.5, 707.10c). Not read: another player, no "instead", an additional copy with no new targets, "that many times plus two", more after the sentence.
 */
export const REPLACEMENT_COPY_SPELL_EXTRA = defineRule<IrAbility>({
  id: 'replacement.copy-spell-extra',
  family: 'replacement',
  leading: ['if'],
  cites: [
    'CR 614.1a (Replacement Effects)',
    'CR 614.5 (Replacement Effects)',
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
  ],
  examples: [
    'If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the additional copy.',
  ],
  rejects: [
    'If you would copy a spell one or more times, instead copy it that many times plus an additional time.',
    'If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the additional copy',
    'If you would copy a spell one or more times, copy it that many times plus an additional time. You may choose new targets for the additional copy.',
    'If you would copy a spell one or more times, instead copy it that many times plus two additional times. You may choose new targets for the additional copies.',
    'If an opponent would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the additional copy.',
    'If you would copy a spell, instead copy it twice. You may choose new targets for the additional copy.',
    'If you would copy a spell one or more times, instead copy it that many times plus an additional time. You may choose new targets for the additional copy. Draw a card.',
  ],
  parse: (ctx, pos) => {
    const id = 'replacement.copy-spell-extra';
    const r = literal(
      'if you would copy a spell one or more times, instead copy it that many times plus an additional time. you may choose new targets for the additional copy.',
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'copySpellExtra',
      args: {},
      optional: false,
      span,
      rule: id,
    };
    return { ok: true, value: replacement(id, span, event), pos: r.pos };
  },
});

export const COPY_SPELL_REPLACEMENT_RULES = [REPLACEMENT_COPY_SPELL_EXTRA].map(quietly);
