/**
 * Effect rule of the Virtue and Valor deck (issue 139, Liberated Livestock): the sentence after the creation of tokens that offers an Aura for each of them. It is no instruction of its own
 * kind: the lowering (`lower/aura-per-token.ts`) reads the tokens from the instruction before it and refuses the sentence after any other.
 */
import { pattern } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.for-each-token-put-aura-attached';

/**
 * `effect.for-each-token-put-aura-attached`: "For each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it." (Liberated Livestock;
 * CR 608.2c, 400.7j, 303.4f, 303.4g: the controller goes through the tokens the instruction before it made, one after the other, and may put one Aura card of their hand or graveyard onto
 * the battlefield attached to that token; an Aura that cannot enchant the token stays where it is). The engine's `forEachCreatedToken` of a `moveToZone` choice of cards with `attachTo`. Not read:
 * "each of those creatures", another kind of card, only the hand or only the graveyard, "target", another host than the token, "tapped", another sentence or a second instruction after it.
 */
export const EFFECT_FOR_EACH_TOKEN_PUT_AURA_ATTACHED = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 400.7j (General)',
    'CR 303.4f (Auras)',
    'CR 303.4g (Auras)',
  ],
  examples: [
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it',
  ],
  rejects: [
    'for each of those creatures, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it',
    'for each of those tokens, you may put an Equipment card from your hand and/or graveyard onto the battlefield attached to it',
    'for each of those tokens, you may put an Aura card from your hand onto the battlefield attached to it',
    'for each of those tokens, you may put an Aura card from your graveyard onto the battlefield attached to it',
    'for each of those tokens, you may put an Aura card from your hand or graveyard onto the battlefield attached to it',
    'for each of those tokens, put an Aura card from your hand and/or graveyard onto the battlefield attached to it',
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield',
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to target creature',
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield tapped attached to it',
    'for each of those tokens, you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it and draw a card',
    'you may put an Aura card from your hand and/or graveyard onto the battlefield attached to it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /for each of those tokens, you may put an Aura card from your hand and\/or graveyard onto the battlefield attached to it(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'forEachTokenPutAura', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const ATTACH_ID = 'effect.for-each-token-attach-equipment';

/**
 * `effect.for-each-token-attach-equipment`: "For each of those tokens, you may attach an Equipment you control to it." (Goldwardens' Gambit; CR 608.2c, 701.3a, 301.5c: the controller goes through the
 * tokens the instructions before it made, one after the other, and may attach an Equipment they control to that token; one that cannot be attached there stays where it is). The engine's
 * `forEachCreatedToken` of a choice of an Equipment and an `attach`. Not read: "each of those creatures", another kind of permanent, "target", another host than the token, no "may", another
 * sentence or a second instruction after it.
 */
export const EFFECT_FOR_EACH_TOKEN_ATTACH_EQUIPMENT = defineRule<Clauses>({
  id: ATTACH_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 701.3a (Attach)',
    'CR 301.5c (Artifacts)',
  ],
  examples: ['for each of those tokens, you may attach an Equipment you control to it'],
  rejects: [
    'for each of those creatures, you may attach an Equipment you control to it',
    'for each of those tokens, you may attach an Aura you control to it',
    'for each of those tokens, attach an Equipment you control to it',
    'for each of those tokens, you may attach an Equipment you control to target creature',
    'for each of those tokens, you may attach an Equipment you control to it and draw a card',
    'for each of those tokens, you may attach an Equipment to it',
    'you may attach an Equipment you control to it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /for each of those tokens, you may attach an Equipment you control to it(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ATTACH_ID, 'forEachTokenAttachEquipment', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const HAND_ID = 'effect.put-aura-from-hand-attached-to-it';

/**
 * `effect.put-aura-from-hand-attached-to-it`: "you may put an Aura card from your hand onto the battlefield attached to it" (Holy Avenger, the trigger of an Equipment about the
 * equipped creature; CR 303.4f, 303.4g, 608.2d, 110.2a: the controller chooses an Aura card of their hand as the instruction runs and puts it onto the battlefield attached to the permanent
 * the Equipment is attached to; an Aura that cannot enchant it stays in the hand). The engine's `moveToZone` of an optional choice of an Aura card of the hand with `attachTo` `attached`.
 * Not read: another kind of card, another zone, "target", another host than "it", no "may", "tapped", another sentence or a second instruction after it.
 */
export const EFFECT_PUT_AURA_FROM_HAND_ATTACHED_TO_IT = defineRule<Clauses>({
  id: HAND_ID,
  family: 'effect',
  leading: ['you', 'put'],
  cites: [
    'CR 303.4f (Auras)',
    'CR 303.4g (Auras)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'you may put an Aura card from your hand onto the battlefield attached to it',
    'put an Aura card from your hand onto the battlefield attached to it',
  ],
  rejects: [
    'you may put an Equipment card from your hand onto the battlefield attached to it',
    'you may put an Aura card from your graveyard onto the battlefield attached to it',
    'you may put an Aura card from your hand onto the battlefield attached to target creature',
    'you may put an Aura card from your hand onto the battlefield',
    'you may put an Aura card from your hand onto the battlefield tapped attached to it',
    'you may put an Aura card from your hand onto the battlefield attached to it and draw a card',
    'you may put two Aura cards from your hand onto the battlefield attached to it',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /(you may )?put an Aura card from your hand onto the battlefield attached to it(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          HAND_ID,
          'putAuraFromHandAttached',
          {
            may: {
              kind: 'flag',
              value: r.value.value[1] !== undefined,
              span: r.value.span,
              rule: HAND_ID,
            },
          },
          r.value.span,
        ),
      ],
      pos: r.pos,
    };
  },
});

const PUT_ATTACH_ID = 'effect.attach-equipment-put-this-way';

/**
 * `effect.attach-equipment-put-this-way`: "If an Equipment is put onto the battlefield this way, you may attach it to a creature you control." (Vault 101: Birthday Party; CR 608.2c,
 * 400.7j, 301.5, 701.3: the sentence after the instruction that put a card onto the battlefield; when what it put is an Equipment, the controller may choose a creature they control and
 * attach it, and with none to choose it stays unattached). The lowering (`lower/aura-per-token.ts`) reads what the instruction before it moved and refuses the sentence after any other. Not
 * read: another kind of permanent, another host, "must", another sentence or a second instruction after it.
 */
export const EFFECT_ATTACH_EQUIPMENT_PUT_THIS_WAY = defineRule<Clauses>({
  id: PUT_ATTACH_ID,
  family: 'effect',
  leading: ['if'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 400.7j (General)',
    'CR 301.5 (Equipment)',
    'CR 701.3 (Attach)',
  ],
  examples: [
    'if an Equipment is put onto the battlefield this way, you may attach it to a creature you control',
  ],
  rejects: [
    'if an Aura is put onto the battlefield this way, you may attach it to a creature you control',
    'if an Equipment is put onto the battlefield this way, attach it to a creature you control',
    'if an Equipment is put onto the battlefield this way, you may attach it to a creature',
    'if an Equipment is put onto the battlefield this way, you may attach it to target creature you control',
    'if an Equipment is put onto the battlefield this way, you may attach it to a creature you control and draw a card',
    'if an Equipment is put onto the battlefield, you may attach it to a creature you control',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /if an Equipment is put onto the battlefield this way, you may attach it to a creature you control(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(PUT_ATTACH_ID, 'attachEquipmentPutThisWay', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

const COPY_ID = 'effect.for-each-attacker-copy-aura-attached';

/**
 * `effect.for-each-attacker-copy-aura-attached`: "For each other attacking creature you control, create a token that's a copy of that Aura attached to that creature." (Three Dog, Galaxy
 * News DJ; CR 707.2, 111.4, 303.4f, 303.4g, 608.2c: the Aura is the one sacrificed earlier in the ability, read from its last known information; one token is made for each other attacking
 * creature, attached to that creature, and a copy that cannot enchant it is not made). The engine's `createToken` of a `copyOf` the sacrificed permanent with `attachToEach`. The lowering
 * refuses the sentence unless the sentence before it sacrificed an Aura. Not read: another group of creatures, "target", a number of tokens, an exception, another sentence or a second instruction after it.
 */
export const EFFECT_FOR_EACH_ATTACKER_COPY_AURA_ATTACHED = defineRule<Clauses>({
  id: COPY_ID,
  family: 'effect',
  leading: ['for'],
  cites: [
    'CR 707.2 (Copying Objects)',
    'CR 111.4 (Tokens)',
    'CR 303.4f (Auras)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    "for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature",
    'for each other attacking creature you control, create a token that’s a copy of that Aura attached to that creature',
  ],
  rejects: [
    "for each attacking creature you control, create a token that's a copy of that Aura attached to that creature",
    "for each other attacking creature, create a token that's a copy of that Aura attached to that creature",
    'for each other attacking creature you control, create two tokens that are copies of that Aura attached to that creature',
    "for each other attacking creature you control, create a token that's a copy of that Aura",
    "for each other attacking creature you control, create a token that's a copy of that Aura attached to target creature",
    "for each other attacking creature you control, create a token that's a copy of that Aura attached to that creature and draw a card",
    "create a token that's a copy of that Aura attached to that creature",
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        /for each other attacking creature you control, create a token that['’]s a copy of that Aura attached to that creature(?![\p{L}\p{N}])(?!\s*(?:,|and\b|then\b))/iu,
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(COPY_ID, 'forEachAttackerCopyAura', {}, r.value.span)],
      pos: r.pos,
    };
  },
});

export const AURA_PER_TOKEN_EFFECT_RULES = [
  EFFECT_ATTACH_EQUIPMENT_PUT_THIS_WAY,
  EFFECT_PUT_AURA_FROM_HAND_ATTACHED_TO_IT,
  EFFECT_FOR_EACH_TOKEN_PUT_AURA_ATTACHED,
  EFFECT_FOR_EACH_TOKEN_ATTACH_EQUIPMENT,
  EFFECT_FOR_EACH_ATTACKER_COPY_AURA_ATTACHED,
];
