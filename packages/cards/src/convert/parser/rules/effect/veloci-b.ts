/**
 * Effect rules of group B of the Veloci-Ramp-Tor deck (issue 137): the card of a permanent's linked exile that is chosen as a target and put into its owner's graveyard.
 */
import { fail, literal, pattern, sequence } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, family, quietly } from '../registry';
import { DAMAGE_AMOUNT } from './bite';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.put-target-exiled-with-graveyard`: "Put target card with mana value X exiled with ~ into its owner's graveyard." (Bronzebeak Foragers; CR 607.2a: a card the linked ability of the
 * permanent exiled; CR 115.1: it is a target; CR 400.3, 406.3: a card goes to its owner's graveyard from exile). The engine's `moveToZone` of the target card of the linked exile to the
 * graveyard (the target slot, `exiledWithSource`, is declared by the noun, and the engine checks as the ability resolves that the card is still exiled with the permanent). Not read:
 * "a card" (a choice, `effect.put-exiled-with`), "each", another zone, "your graveyard", "exiled with" another object, a trailing word.
 */
export const EFFECT_PUT_TARGET_EXILED_WITH_GRAVEYARD = defineRule<Clauses>({
  id: 'effect.put-target-exiled-with-graveyard',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 607.2a (Linked Abilities)',
    'CR 115.1 (Targets)',
    'CR 400.3 (General)',
    'CR 406.3 (Exile)',
  ],
  examples: [
    "put target card with mana value X exiled with ~ into its owner's graveyard",
    "put target card exiled with ~ into its owner's graveyard",
    "put target creature card exiled with ~ into its owner's graveyard",
    'put target card exiled with ~ into its owner’s graveyard',
  ],
  rejects: [
    "put a card exiled with ~ into its owner's graveyard",
    "put each card exiled with ~ into its owner's graveyard",
    'put target card exiled with ~ into your graveyard',
    "put target card exiled with ~ into its owner's hand",
    "put target card exiled with that creature into its owner's graveyard",
    "put target card exiled with ~ into its owner's graveyard and draw a card",
    'put target card exiled with ~',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.put-target-exiled-with-graveyard';
    const r = sequence(
      literal('put '),
      family<IrNoun>('noun', { only: ['noun.target-card-exiled-with-self'] }),
      pattern(/ into its owner['’]s graveyard(?![\p{L}\p{N}])/iu),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [, objects] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'putTargetExiledWithGraveyard', { objects }, span)],
      pos: r.pos,
    };
  },
});

/**
 * `effect.damage-to-it`: "~ deals 2 damage to it." (Marauding Raptor; CR 120.2, 120.3: damage to an object, from the source of the ability; CR 603.2: "it" is the creature whose
 * event started the trigger). The engine's `dealDamage` to the object "it" names, which the binding pass and the lowering take from the event of the trigger (a line with no such object
 * is not lowered, never guessed). Not read: another recipient, "it" before anything else is said of it ("to it and each opponent"), a trailing word.
 */
export const EFFECT_DAMAGE_TO_IT = defineRule<Clauses>({
  id: 'effect.damage-to-it',
  family: 'effect',
  leading: ['~'],
  cites: ['CR 120.2 (Damage)', 'CR 120.3 (Damage)', 'CR 603.2 (Handling Triggered Abilities)'],
  examples: ['~ deals 2 damage to it', '~ deals 3 damage to it', '~ deals X damage to it'],
  rejects: [
    '~ deals 2 damage to its controller',
    '~ deals 2 damage to it and each opponent',
    '~ deals 2 damage to itself',
    '~ deals 2 damage to that creature',
    '~ deals 2 damage to item',
    '~ deals 2 damage to it for each creature you control',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.damage-to-it';
    const r = sequence(
      literal('~ deals '),
      DAMAGE_AMOUNT,
      literal(' to '),
      family<IrNoun>('noun', { only: ['noun.it'] }),
    )(ctx, pos);
    if (!r.ok) return r;
    if (!/^(?:\.|$)/u.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const [, amount, , to] = r.value;
    const span = { start: pos, end: r.pos };
    return {
      ok: true,
      value: [makeClause(id, 'dealDamageToIt', { amount, to }, span)],
      pos: r.pos,
    };
  },
});

/** Quiet: a line these rules do not read stops where it always did. */
export const VELOCI_B_EFFECT_RULES = [
  quietly(EFFECT_PUT_TARGET_EXILED_WITH_GRAVEYARD),
  quietly(EFFECT_DAMAGE_TO_IT),
];
