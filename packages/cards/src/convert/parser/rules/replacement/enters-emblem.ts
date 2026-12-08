/**
 * Replacement rule of Tibalt, Cosmic Impostor: `As ~ enters, you get an emblem with "..."` (CR 114.1, 114.2, 614.12: the player gets the emblem as the permanent enters).
 */
import { fail, pattern } from '../../combinators';
import type { IrAbility, IrClause } from '../../ir/types';
import { EMBLEM_ABILITY } from '../effect/planeswalker';
import { defineRule, quietly } from '../registry';
import { replacement } from './shared';

const ID = 'replacement.as-enters-get-emblem';

/**
 * `replacement.as-enters-get-emblem`: `As ~ enters, you get an emblem with "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those
 * spells."` (Tibalt, Cosmic Impostor; CR 114.1, 114.2, 114.4, 614.12, 607.2a, unchecked: the CR text was not at hand). As the permanent enters, its controller gets an emblem with the
 * abilities in the quotes, which read the cards the permanent exiles. The engine's `asEntersEmblem`. The quoted text is an ability of its own (a static, a triggered or an activated
 * ability), read as the emblem of `effect.get-emblem` is. Not read: "may" or a condition, an emblem for another player, no quotes, text after the quote, "enters tapped".
 */
export const REPLACEMENT_AS_ENTERS_GET_EMBLEM = defineRule<IrAbility>({
  id: ID,
  family: 'replacement',
  leading: ['as'],
  cites: [
    'CR 114.1 (Emblems)',
    'CR 114.2 (Emblems)',
    'CR 114.4 (Emblems)',
    'CR 614.12 (Replacement Effects)',
    'CR 607.2a (Linked Abilities)',
  ],
  examples: [
    'As ~ enters, you get an emblem with "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells."',
    'As ~ enters the battlefield, you get an emblem with "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells."',
  ],
  rejects: [
    'As ~ enters, you get an emblem',
    'As ~ enters, you get an emblem with',
    'As ~ enters, you get an emblem with You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells.',
    'As ~ enters, you may get an emblem with "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells."',
    'As ~ enters, target opponent gets an emblem with "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells."',
    'As ~ enters, you get an emblem with "Draw a card."',
    'As ~ enters, you get an emblem with "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells." Draw a card.',
    'When ~ enters, you get an emblem with "You may play cards exiled with ~, and you may spend mana as though it were mana of any color to cast those spells."',
  ],
  parse: (ctx, pos) => {
    const open = pattern(/as ~ enters(?: the battlefield)?, you get an emblem with /iu)(ctx, pos);
    if (!open.ok) return open;
    const quoted = EMBLEM_ABILITY(ctx, open.pos);
    if (!quoted.ok) return fail(ctx, pos);
    const span = { start: pos, end: quoted.pos };
    const event: IrClause = {
      kind: 'clause',
      verb: 'entersGetEmblem',
      args: { emblem: quoted.value },
      optional: false,
      span,
      rule: ID,
    };
    return { ok: true, value: replacement(ID, span, event), pos: quoted.pos };
  },
});

export const ENTERS_EMBLEM_REPLACEMENT_RULES = [REPLACEMENT_AS_ENTERS_GET_EMBLEM].map(quietly);
