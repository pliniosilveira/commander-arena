/**
 * Effects of Cass, Hand of Vengeance (CR 701.3, 303.4f, 603.10a, 608.2d): what a permanent that died had attached goes back to a creature. "Return any number of Aura cards that were
 * attached to it from your graveyard to the battlefield attached to target creature, then attach any number of Equipment that were attached to it to that creature." Neither names its
 * cards as targets: they are chosen as the effect resolves, among the cards that were attached to the permanent the trigger is about.
 */
import { literal, refuseAt, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const TARGET_HOST = refuseAt(
  family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
  (n) => !n.plural && n.count === undefined && n.upTo !== true,
  (_n, _ctx, start) => start,
);

/**
 * `effect.return-attached-auras-to-target`: "return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to target creature". The Aura
 * cards are those that were attached to the permanent the trigger is about; the host is a target of the ability. Not read: another card kind, "all", "up to one", "that was attached", a
 * graveyard that is not yours, no host.
 */
export const EFFECT_RETURN_ATTACHED_AURAS = defineRule<Clauses>({
  id: 'effect.return-attached-auras-to-target',
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 303.4f (Auras)',
    'CR 603.10a (Handling Triggered Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
  ],
  examples: [
    'return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to target creature',
    'return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to target creature you control',
  ],
  rejects: [
    'return any number of Aura cards that were attached to it from your graveyard to the battlefield',
    'return all Aura cards that were attached to it from your graveyard to the battlefield attached to target creature',
    'return any number of Aura cards that were attached to it from a graveyard to the battlefield attached to target creature',
    'return any number of Equipment cards that were attached to it from your graveyard to the battlefield attached to target creature',
    'return any number of Aura cards that were attached to it from your graveyard to your hand',
    'return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to two target creatures',
  ],
  parse: single(
    'effect.return-attached-auras-to-target',
    sequence(
      literal(
        'return any number of Aura cards that were attached to it from your graveyard to the battlefield attached to ',
      ),
      TARGET_HOST,
    ),
    ([, host]) => ({ verb: 'returnAttachedAuras', args: { host } }),
  ),
});

/**
 * `effect.attach-attached-equipment-to-that`: "attach any number of Equipment that were attached to it to that creature". The Equipment are those that were attached to the permanent the
 * trigger is about; the host is the permanent an earlier part of the text named. Not read: "all", "up to one", another subtype, a host that is not "that creature", no host.
 */
export const EFFECT_ATTACH_ATTACHED_EQUIPMENT = defineRule<Clauses>({
  id: 'effect.attach-attached-equipment-to-that',
  family: 'effect',
  leading: ['attach'],
  cites: ['CR 701.3 (Attach)', 'CR 301.5 (Equipment)', 'CR 603.10a (Handling Triggered Abilities)'],
  examples: [
    'attach any number of Equipment that were attached to it to that creature',
    'attach any number of Equipment that were attached to it to that permanent',
  ],
  rejects: [
    'attach all Equipment that were attached to it to that creature',
    'attach any number of Aura cards that were attached to it to that creature',
    'attach any number of Equipment that were attached to it to target creature',
    'attach any number of Equipment that were attached to it',
    'attach any number of Equipment that were attached to it to those creatures',
  ],
  parse: single(
    'effect.attach-attached-equipment-to-that',
    sequence(
      literal('attach any number of Equipment that were attached to it to '),
      family<IrNoun>('noun', { only: ['noun.that-object'] }),
    ),
    ([, host]) => ({ verb: 'attachAttachedEquipment', args: { host } }),
  ),
});

export const ATTACHED_CARDS_RULES = [
  EFFECT_RETURN_ATTACHED_AURAS,
  EFFECT_ATTACH_ATTACHED_EQUIPMENT,
];
