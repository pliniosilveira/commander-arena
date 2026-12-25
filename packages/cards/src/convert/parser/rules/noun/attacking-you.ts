/**
 * "Target creature that's attacking you or a planeswalker you control" (Soul Snare, CR 508.1b, 506.3, 115.1): one creature on the battlefield that was declared as an attacker
 * whose attack target is the controller of the ability as a player or a planeswalker that player controls (a battle is never covered). The engine's
 * `ObjectFilter.attackingYou: 'orPlaneswalkers'`, read as the target is chosen and again as the ability resolves (CR 608.2b).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { BOUNDARY } from './phrases';

export const NOUN_TARGET_CREATURE_ATTACKING_YOU = defineRule<IrNoun>({
  id: 'noun.target-creature-attacking-you',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 508.1b (Declare Attackers Step)', 'CR 506.3 (Combat Phase)', 'CR 115.1 (Targets)'],
  examples: ["target creature that's attacking you or a planeswalker you control"],
  rejects: [
    "target creature that's attacking you",
    "target creature that's attacking you or a planeswalker",
    "target creature that's attacking a planeswalker you control",
    "target creatures that's attacking you or a planeswalker you control",
    "target creature that's attacking you or planeswalkers you control",
    "target creature you control that's attacking you or a planeswalker you control",
    "target permanent that's attacking you or a planeswalker you control",
    "creature that's attacking you or a planeswalker you control",
    "target creature that's attacking you or a planeswalker you control or",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `target creature that['’]s attacking you or a planeswalker you control${BOUNDARY}`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        attackingYou: 'orPlaneswalkers',
        raw: r.value[0],
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.target-creature-attacking-you',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.target-creature-attacking-you-plain`: "target creature attacking you" (Lulu, Stern Guardian, CR 508.1b, 506.3, 115.1): one creature on the battlefield that was declared as an
 * attacker whose attack target is the controller of the ability as a player; a planeswalker or battle they control does not count. The engine's `ObjectFilter.attackingYou: true`,
 * read as the target is chosen and again as the ability resolves (CR 608.2b). "That's attacking you" is the same words with a relative clause.
 */
export const NOUN_TARGET_CREATURE_ATTACKING_YOU_PLAIN = defineRule<IrNoun>({
  id: 'noun.target-creature-attacking-you-plain',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 508.1b (Declare Attackers Step)', 'CR 506.3 (Combat Phase)', 'CR 115.1 (Targets)'],
  examples: ['target creature attacking you', "target creature that's attacking you"],
  rejects: [
    'target creature attacking you or a planeswalker you control',
    "target creature that's attacking you or a planeswalker you control",
    'target creature attacking a planeswalker you control',
    'target creatures attacking you',
    'target creature you control attacking you',
    'target permanent attacking you',
    'creature attacking you',
    'target creature attacking you and',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`target creature (?:that['’]s )?attacking you(?! (?:or|and)\\b)${BOUNDARY}`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: { zone: 'battlefield', types: ['creature'], attackingYou: true, raw: r.value[0] },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.target-creature-attacking-you-plain',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.target-creature-attacking-that-player`: "target nontoken creature that's attacking that player" (Echoing Assault, CR 508.1b, 508.6, 115.1): one creature on the battlefield (a nontoken
 * one when the words say so) declared as an attacker whose attack target is the player the trigger is about, as a player; a planeswalker or battle they control does not count. The engine's
 * `ObjectFilter.attackingOpponents: 'triggerAttacked'`, read as the target is chosen and again as the ability resolves (CR 608.2b); the lowering reads it only in a trigger with one
 * occurrence for each player attacked ("Whenever you attack a player"). Not read: "that opponent", "or a planeswalker", another kind of permanent, several targets, a controller.
 */
export const NOUN_TARGET_CREATURE_ATTACKING_THAT_PLAYER = defineRule<IrNoun>({
  id: 'noun.target-creature-attacking-that-player',
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    "target nontoken creature that's attacking that player",
    "target creature that's attacking that player",
    'target creature attacking that player',
    'target nontoken creature attacking that player',
  ],
  rejects: [
    "target nontoken creature that's attacking that opponent",
    "target creature that's attacking that player or a planeswalker they control",
    "target creature that's attacking that player and",
    "target creatures that's attacking that player",
    "target creature you control that's attacking that player",
    "target permanent that's attacking that player",
    "target nontoken permanent that's attacking that player",
    "nontoken creature that's attacking that player",
    "target creature that's attacking that players",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `target (nontoken )?creature (?:that['’]s )?attacking that player(?! (?:or|and)\\b)${BOUNDARY}(?!['’])`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        ...(r.value[1] === undefined ? {} : { token: false }),
        attackingOpponents: 'triggerAttacked',
        raw: r.value[0],
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.target-creature-attacking-that-player',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.other-creatures-you-control-attacking-that-player`: "other creatures you control attacking that player" (Namor, Atlantean King, CR 508.1b, 508.6, 611.2c): the creatures of the
 * controller, the permanent with the ability left out, declared as attackers whose attack target is the player the trigger is about, as a player. A group fixed as the effect resolves. The
 * engine's `ObjectFilter.attackingOpponents: 'triggerAttacked'`. Not read: "that opponent", "or a planeswalker", the singular, another kind of permanent, a controller other than you.
 */
export const NOUN_OTHER_CREATURES_ATTACKING_THAT_PLAYER = defineRule<IrNoun>({
  id: 'noun.other-creatures-you-control-attacking-that-player',
  family: 'noun',
  leading: ['other'],
  cites: [
    'CR 508.1b (Declare Attackers Step)',
    'CR 508.6 (Declare Attackers Step)',
    'CR 611.2c (Continuous Effects)',
  ],
  examples: ['other creatures you control attacking that player'],
  rejects: [
    'other creatures you control attacking that opponent',
    'other creature you control attacking that player',
    'other creatures attacking that player',
    'other creatures you control attacking that player or a planeswalker they control',
    'other creatures you control attacking that players',
    'other permanents you control attacking that player',
    'creatures you control attacking that player',
    'other creatures your opponents control attacking that player',
    'other creatures you control that are attacking that player',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `other creatures you control attacking that player(?! (?:or|and)\\b)${BOUNDARY}(?!['’])`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'each',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        controller: 'you',
        attackingOpponents: 'triggerAttacked',
        raw: r.value[0],
      },
      upTo: false,
      plural: true,
      other: true,
      span: { start: pos, end: r.pos },
      rule: 'noun.other-creatures-you-control-attacking-that-player',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.target-creature-blocking-attached`: "target creature that's blocking equipped creature" (Plasma Caster, CR 509.1g, 301.5, 115.1): one creature on the battlefield declared as a
 * blocker of the creature the Equipment is attached to ("enchanted creature" for an Aura). The engine's `ObjectFilter.blockingAttached`, read as the target is chosen and again as the ability
 * resolves (CR 608.2b). Not read: another kind of permanent, several targets, "blocking it", a controller, "equipped creature" without a blocker.
 */
export const NOUN_TARGET_CREATURE_BLOCKING_ATTACHED = defineRule<IrNoun>({
  id: 'noun.target-creature-blocking-attached',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 509.1g (Declare Blockers Step)', 'CR 301.5 (Artifacts)', 'CR 115.1 (Targets)'],
  examples: [
    "target creature that's blocking equipped creature",
    'target creature blocking equipped creature',
    "target creature that's blocking enchanted creature",
  ],
  rejects: [
    "target creature that's blocking equipped creatures",
    "target creatures that's blocking equipped creature",
    "target creature you control that's blocking equipped creature",
    "target permanent that's blocking equipped creature",
    "target creature that's blocking equipped creature or",
    "target creature that's blocking equipped",
    "target creature that's blocking it",
    "creature that's blocking equipped creature",
    "target creature that's blocking equipped creature's",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(
        `target creature (?:that['’]s )?blocking (?:equipped|enchanted) creature(?! (?:or|and)\\b)${BOUNDARY}(?!['’])`,
        'iu',
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        blockingAttached: true,
        raw: r.value[0],
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.target-creature-blocking-attached',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

/**
 * `noun.target-creature-it-blocks`: "target creature it's blocking" (Serene Master, CR 509.1g, 115.1): one creature on the battlefield that the source is blocking. The engine's
 * `ObjectFilter.blockedBySource`, read as the target is chosen and again as the ability resolves (CR 608.2b). Not read: another kind of permanent, several targets, "it's blocked by".
 */
export const NOUN_TARGET_CREATURE_IT_BLOCKS = defineRule<IrNoun>({
  id: 'noun.target-creature-it-blocks',
  family: 'noun',
  leading: ['target'],
  cites: ['CR 509.1g (Declare Blockers Step)', 'CR 115.1 (Targets)'],
  examples: ["target creature it's blocking", "target creature ~'s blocking"],
  rejects: [
    "target creature it's blocked by",
    "target creatures it's blocking",
    "target permanent it's blocking",
    "creature it's blocking",
    'target creature blocking it',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      new RegExp(`target creature (?:it|~)['’]s blocking${BOUNDARY}(?!['’])`, 'iu'),
    )(ctx, pos);
    if (!r.ok) return r;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'target',
      filter: {
        zone: 'battlefield',
        types: ['creature'],
        blockedBySource: true,
        raw: r.value[0],
      },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos, end: r.pos },
      rule: 'noun.target-creature-it-blocks',
    };
    return { ok: true, value: noun, pos: r.pos };
  },
});

export const ATTACKING_YOU_NOUN_RULES = [
  NOUN_TARGET_CREATURE_BLOCKING_ATTACHED,
  NOUN_TARGET_CREATURE_IT_BLOCKS,
  NOUN_TARGET_CREATURE_ATTACKING_YOU,
  NOUN_TARGET_CREATURE_ATTACKING_YOU_PLAIN,
  NOUN_TARGET_CREATURE_ATTACKING_THAT_PLAYER,
  NOUN_OTHER_CREATURES_ATTACKING_THAT_PLAYER,
];
