/**
 * Static abilities of two cards of the Peer Through Time deck (issue 235).
 *
 * - `static.pt-exiled-creature-card`: "~ gets +X/+Y, where X is the exiled creature card's power and Y is its toughness." (Phyrexian Ingester; CR 607.2a, 208.1, 613.4c): the
 *   card the permanent exiled with its linked ability, read as the layers are worked out. A card that is not a creature card gives nothing.
 * - `static.enter-as-copy-of-enchanted`: "Nontoken creatures you control enter as a copy of enchanted creature." (Infinite Reflection; CR 614.1c, 614.12, 707.2): a replacement
 *   effect of the Aura for the permanents that enter. The subject is a group the noun describes.
 */
import { pattern, quiet, sequence } from '../../combinators';
import type { IrNoun, IrStatic } from '../../ir/types';
import { defineRule, family } from '../registry';
import { staticOf } from './angels-words';

export const STATIC_PT_EXILED_CREATURE_CARD = defineRule<IrStatic>({
  id: 'static.pt-exiled-creature-card',
  family: 'static',
  leading: ['~'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 208.1 (Power/Toughness)',
    'CR 613.4c (Interaction of Continuous Effects)',
  ],
  examples: [
    "~ gets +X/+Y, where X is the exiled creature card's power and Y is its toughness.",
    '~ gets +X/+Y, where X is the exiled creature card’s power and Y is its toughness.',
  ],
  rejects: [
    "~ gets +X/+Y, where X is the exiled card's power and Y is its toughness.",
    "~ gets +X/+Y, where X is the exiled creature card's toughness and Y is its power.",
    "~ gets +X/+X, where X is the exiled creature card's power.",
    "Equipped creature gets +X/+Y, where X is the exiled creature card's power and Y is its toughness.",
    "~ gets +X/+Y, where X is the exiled creature card's power and Y is its toughness",
  ],
  parse: (ctx, pos) => {
    const self = quiet(family<IrNoun>('noun', { only: ['noun.self'] }))(ctx, pos);
    if (!self.ok) return self;
    const rest = pattern(
      / gets \+X\/\+Y, where X is the exiled creature card['’]s power and Y is its toughness\./u,
    )(ctx, self.pos);
    if (!rest.ok) return rest;
    return {
      ok: true,
      value: staticOf(
        'static.pt-exiled-creature-card',
        self.value,
        [{ kind: 'ptExiledCreatureCard' }],
        pos,
        rest.pos,
      ),
      pos: rest.pos,
    };
  },
});

export const STATIC_ENTER_AS_COPY_OF_ENCHANTED = defineRule<IrStatic>({
  id: 'static.enter-as-copy-of-enchanted',
  family: 'static',
  leading: [],
  cites: [
    'CR 614.1c (Replacement Effects)',
    'CR 614.12 (Replacement Effects)',
    'CR 707.2 (Copying Objects)',
  ],
  examples: ['Nontoken creatures you control enter as a copy of enchanted creature.'],
  rejects: [
    'Nontoken creatures you control enter as a copy of that creature.',
    'Nontoken creatures you control enter as a copy of equipped creature.',
    'Nontoken creatures you control enter tapped as a copy of enchanted creature.',
    'Nontoken creatures you control enter as a copy of enchanted creature, except they have haste.',
    'Nontoken creatures you control enter as a copy of enchanted creature',
  ],
  parse: (ctx, pos) => {
    const r = sequence(
      quiet(family<IrNoun>('noun', { only: ['noun.plain-permanents'] })),
      pattern(/ enter(?: the battlefield)? as a copy of enchanted creature\./iu),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: staticOf(
        'static.enter-as-copy-of-enchanted',
        r.value[0],
        [{ kind: 'entersAsCopyOfEnchanted' }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const EXILED_CARD_PT_STATIC_RULES = [
  STATIC_PT_EXILED_CREATURE_CARD,
  STATIC_ENTER_AS_COPY_OF_ENCHANTED,
] as const;
