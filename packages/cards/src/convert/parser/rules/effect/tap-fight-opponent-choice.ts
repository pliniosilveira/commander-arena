/**
 * `effect.tap-fight-opponent-choice`: "tap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other" (Magus of the Arena;
 * CR 701.26a, 701.14a, 601.2c, 109.4; rulings 2007-02-01): two target slots, the second chosen by an opponent of the activator's choice among the creatures they control; both creatures are
 * tapped, then they fight (with one of them gone, the other is tapped and no damage is dealt). Two sentences the segmenter keeps together. The engine's `tap` of each target and `fight`,
 * the second slot `chosenByOpponentControlling`. Not read: another permanent type, "untap", a fight with a third creature.
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule } from '../registry';
import { type Clauses, makeClause } from './operands';

const ID = 'effect.tap-fight-opponent-choice';

const SWAP_ID = 'effect.swap-artifact-with-graveyard-card';

/**
 * `effect.swap-artifact-with-graveyard-card`: "choose target artifact a player controls and target artifact card in that player's graveyard. If both targets are still legal as this ability
 * resolves, that player simultaneously sacrifices the artifact and returns the artifact card to the battlefield" (Goblin Welder; CR 115.1, 109.4, 608.2b, 701.21a; ruling 2008-08-01: with
 * either target illegal, nothing happens). Two sentences the segmenter keeps together. Two slots, the second a card of the graveyard of the first one's controller (`sameControllerAs`); the
 * engine's `conditional` of `allTargetsLegal`, then the sacrifice by its controller and the return under its owner's control. Not read: another card type, "you control", another order.
 */
export const EFFECT_SWAP_ARTIFACT_WITH_GRAVEYARD_CARD = defineRule<Clauses>({
  id: SWAP_ID,
  family: 'effect',
  leading: ['choose'],
  cites: [
    'CR 115.1 (Targets)',
    'CR 109.4 (Objects)',
    'CR 608.2b (Resolving Spells and Abilities)',
    'CR 701.21a (Sacrifice)',
  ],
  examples: [
    "choose target artifact a player controls and target artifact card in that player's graveyard. If both targets are still legal as this ability resolves, that player simultaneously sacrifices the artifact and returns the artifact card to the battlefield",
  ],
  rejects: [
    "choose target artifact a player controls and target artifact card in that player's graveyard",
    "choose target creature a player controls and target creature card in that player's graveyard. If both targets are still legal as this ability resolves, that player simultaneously sacrifices the creature and returns the creature card to the battlefield",
    'choose target artifact you control and target artifact card in your graveyard. If both targets are still legal as this ability resolves, you simultaneously sacrifice the artifact and return the artifact card to the battlefield',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /choose target artifact a player controls and target artifact card in that player['’]s graveyard\. if both targets are still legal as this ability resolves, that player simultaneously sacrifices the artifact and returns the artifact card to the battlefield(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(SWAP_ID, 'swapArtifactWithGraveyardCard', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});

const OFFERING_ID = 'effect.offering-opponent-choice-pair';

/**
 * `effect.offering-opponent-choice-pair`: "destroy target nonbasic land you don't control and target nonbasic land of an opponent's choice you don't control" and "~ deals 7 damage to target
 * creature you don't control and 7 damage to target creature of an opponent's choice you don't control" (Volcanic Offering; CR 601.2c, 115.1, 109.4, 701.8a, 120.3; ruling 2014-11-07: the
 * caster chooses the opponents as the spell is cast). Two slots of the same kind of permanent the caster doesn't control, the second chosen by an opponent of the caster's choice; the
 * engine's `destroy` of each, or `dealDamage` to each. Not read: another permanent type, "they control", two different nouns or amounts.
 */
export const EFFECT_OFFERING_OPPONENT_CHOICE_PAIR = defineRule<Clauses>({
  id: OFFERING_ID,
  family: 'effect',
  leading: ['destroy', '~'],
  cites: [
    'CR 601.2c (Casting Spells)',
    'CR 115.1 (Targets)',
    'CR 109.4 (Objects)',
    'CR 701.8a (Destroy)',
    'CR 120.3 (Damage)',
  ],
  examples: [
    "destroy target nonbasic land you don't control and target nonbasic land of an opponent's choice you don't control",
    "~ deals 7 damage to target creature you don't control and 7 damage to target creature of an opponent's choice you don't control",
    'destroy target creature you don’t control and target creature of an opponent’s choice you don’t control',
  ],
  rejects: [
    "destroy target nonbasic land you don't control and target creature of an opponent's choice you don't control",
    "~ deals 7 damage to target creature you don't control and 5 damage to target creature of an opponent's choice you don't control",
    "destroy target nonbasic land you don't control and target nonbasic land of an opponent's choice they control",
    "destroy target artifact you don't control and target artifact of an opponent's choice you don't control",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /(?:destroy target (nonbasic land|creature) you don['’]t control and target \1 of an opponent['’]s choice you don['’]t control|~ deals (\d+) damage to target (creature) you don['’]t control and \2 damage to target \3 of an opponent['’]s choice you don['’]t control)(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const noun = (r.value[1] ?? r.value[3] ?? '').toLowerCase();
    const damage = r.value[2];
    // The two slots, as target nouns so they are numbered with the other targets of the face (`bind`).
    const text = (r.value[0] ?? '').toLowerCase();
    const first = text.indexOf('target ');
    const second = text.indexOf('target ', first + 1);
    const slot = (at: number): IrNoun => ({
      kind: 'noun',
      det: 'target',
      filter: { raw: noun },
      upTo: false,
      plural: false,
      other: false,
      span: { start: pos + at, end: pos + at + 'target '.length + noun.length },
      rule: OFFERING_ID,
    });
    return {
      ok: true,
      value: [
        makeClause(
          OFFERING_ID,
          'offeringOpponentChoicePair',
          {
            land: { kind: 'flag', value: noun === 'nonbasic land', span, rule: OFFERING_ID },
            mine: slot(first),
            theirs: slot(second),
            ...(damage === undefined
              ? {}
              : { amount: { kind: 'number', value: Number(damage), span } }),
          },
          span,
        ),
      ],
      pos: r.pos,
    };
  },
});

export const EFFECT_TAP_FIGHT_OPPONENT_CHOICE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['tap'],
  cites: [
    'CR 701.26a (Tap and Untap)',
    'CR 701.14a (Fight)',
    'CR 601.2c (Casting Spells)',
    'CR 109.4 (Objects)',
  ],
  examples: [
    "tap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other",
    'tap target creature you control and target creature of an opponent’s choice they control. Those creatures fight each other',
  ],
  rejects: [
    "tap target creature you control and target creature of an opponent's choice they control",
    'tap target creature you control and target creature an opponent controls. Those creatures fight each other',
    "untap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /tap target creature you control and target creature of an opponent['’]s choice they control\. those creatures fight each other(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    return {
      ok: true,
      value: [makeClause(ID, 'tapFightOpponentChoice', {}, { start: pos, end: r.pos })],
      pos: r.pos,
    };
  },
});
