/**
 * `effect.tap-fight-opponent-choice`: "tap target creature you control and target creature of an opponent's choice they control. Those creatures fight each other" (Magus of the Arena;
 * CR 701.26a, 701.14a, 601.2c, 109.4; rulings 2007-02-01): two target slots, the second chosen by an opponent of the activator's choice among the creatures they control; both creatures are
 * tapped, then they fight (with one of them gone, the other is tapped and no damage is dealt). Two sentences the segmenter keeps together. The engine's `tap` of each target and `fight`,
 * the second slot `chosenByOpponentControlling`. Not read: another permanent type, "untap", a fight with a third creature.
 */
import { pattern } from '../../combinators';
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
