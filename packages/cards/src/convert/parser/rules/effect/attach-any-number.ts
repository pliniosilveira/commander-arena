/**
 * Effects that attach "any number of" Auras and Equipment to the permanent with the ability (CR 701.3, 303.4f, 608.2d): Heavenly Blademaster ("attach any number of Auras and Equipment you
 * control to it") and Bruna, Light of Alabaster ("attach to it any number of Auras on the battlefield", "put onto the battlefield attached to it any number of Aura cards that could enchant
 * it from your graveyard and/or hand"). The controller chooses as the effect resolves, so no Aura or Equipment is a target.
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import type { IrNameArg, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';

/** The permanent that gets them: the permanent with the ability, as "it" or `~` (the binding pass says which one "it" is). */
const HOST = family<IrNoun>('noun', { only: ['noun.it', 'noun.self'] });

/** Ardenn: a target as the host, "target creature", "target permanent or player"; the lowering refuses anything that is not one target. */
const TARGET_HOST = family<IrNoun>('noun');

/** "Auras and Equipment you control", "Auras you control": what Heavenly Blademaster moves; the permanents the controller controls ("Equipment you control" alone is `effect.attach-any-number-of-equipment-to-it`). */
const OWN_ATTACHMENTS = map(
  spanned(pattern(new RegExp(`(Auras and Equipment|Auras) you control${BOUNDARY}`, 'iu'))),
  ({ span, value }): IrNameArg => ({
    kind: 'name',
    name: `${(value[1] ?? '').toLowerCase()}:you`,
    span,
    rule: 'effect.attach-any-number',
  }),
);

/** "Auras on the battlefield": what Bruna moves, whoever controls them. */
const BATTLEFIELD_AURAS = map(
  spanned(pattern(new RegExp(`Auras on the battlefield${BOUNDARY}`, 'iu'))),
  ({ span }): IrNameArg => ({
    kind: 'name',
    name: 'auras:battlefield',
    span,
    rule: 'effect.attach-any-number',
  }),
);

/**
 * `effect.attach-any-number`: "attach any number of Auras and Equipment you control to it", "attach to it any number of Auras on the battlefield". The controller chooses none to all of
 * them as the effect resolves (CR 608.2d); one that could not be attached to the permanent (CR 701.3b) is not offered. Not read: "all", "up to one", a target, another host than "it" or
 * `~`, another group ("Auras you don't control", "creatures"), no host.
 */
export const EFFECT_ATTACH_ANY_NUMBER = defineRule<Clauses>({
  id: 'effect.attach-any-number',
  family: 'effect',
  leading: ['attach'],
  cites: [
    'CR 701.3 (Attach)',
    'CR 701.3b (Attach)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 303.4 (Auras)',
    'CR 301.5 (Equipment)',
  ],
  examples: [
    'attach any number of Auras and Equipment you control to it',
    'attach any number of Auras you control to ~',
    'attach any number of Auras and Equipment you control to target creature',
    'attach any number of Auras and Equipment you control to target permanent or player',
    'attach to it any number of Auras on the battlefield',
    'attach to ~ any number of Auras on the battlefield',
  ],
  rejects: [
    'attach any number of Equipment you control to it',
    'attach all Auras and Equipment you control to it',
    'attach up to one Aura you control to it',
    'attach any number of Auras and Equipment to it',
    'attach any number of Auras and Equipment you control',
    'attach any number of creatures you control to it',
    'attach any number of Auras and Equipment you control to it and',
    'attach to it any number of Equipment on the battlefield',
    'attach to target creature any number of Auras on the battlefield',
    'attach any number of Auras you don’t control to it',
  ],
  parse: single(
    'effect.attach-any-number',
    choice(
      map(
        sequence(literal('attach any number of '), OWN_ATTACHMENTS, literal(' to '), HOST),
        ([, what, , host]) => ({ what, host }),
      ),
      map(
        sequence(literal('attach any number of '), OWN_ATTACHMENTS, literal(' to '), TARGET_HOST),
        ([, what, , host]) => ({ what, host }),
      ),
      map(
        sequence(literal('attach to '), HOST, literal(' any number of '), BATTLEFIELD_AURAS),
        ([, host, , what]) => ({ what, host }),
      ),
    ),
    ({ what, host }) => ({ verb: 'attachAnyNumberToSource', args: { what, host } }),
  ),
});

/**
 * `effect.put-auras-attached-to-it`: "put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard and/or hand" (Bruna, Light of Alabaster;
 * CR 303.4f, 303.4g, 608.2d, 110.2a). The controller chooses none to all of the Aura cards of their hand and graveyard; an Aura that could not enchant the permanent is not offered
 * (CR 303.4g). Not read: "all", another card kind, one zone only, a graveyard that is not yours, no host.
 */
export const EFFECT_PUT_AURAS_ATTACHED_TO_IT = defineRule<Clauses>({
  id: 'effect.put-auras-attached-to-it',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 303.4f (Auras)',
    'CR 303.4g (Auras)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard and/or hand',
    'put onto the battlefield attached to ~ any number of Aura cards that could enchant it from your graveyard and/or hand',
  ],
  rejects: [
    'put onto the battlefield attached to it all Aura cards that could enchant it from your graveyard and/or hand',
    'put onto the battlefield attached to it any number of Aura cards from your graveyard and/or hand',
    'put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard',
    'put onto the battlefield attached to it any number of Aura cards that could enchant it from a graveyard and/or hand',
    'put onto the battlefield attached to it any number of Equipment cards that could enchant it from your graveyard and/or hand',
    'put onto the battlefield attached to target creature any number of Aura cards that could enchant it from your graveyard and/or hand',
    'put onto the battlefield attached to it any number of Aura cards that could enchant it from your graveyard and/or hand and',
  ],
  parse: single(
    'effect.put-auras-attached-to-it',
    sequence(
      literal('put onto the battlefield attached to '),
      HOST,
      literal(' any number of Aura cards that could enchant it from your graveyard and/or hand'),
    ),
    ([, host]) => ({ verb: 'putAurasAttachedToIt', args: { host } }),
  ),
});

export const ATTACH_ANY_NUMBER_RULES = [EFFECT_ATTACH_ANY_NUMBER, EFFECT_PUT_AURAS_ATTACHED_TO_IT];
