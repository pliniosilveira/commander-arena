/**
 * The lowering of `rules/effect/villainous.ts` (CR 701.55a-d): the engine's `villainousChoice`, whose options say "that player" as `chosenPlayer`, which the engine sets to
 * the player facing the choice.
 */
import type { Effect, InlineChoice, ObjectSelector, PlayerSelector } from '@commander-arena/engine';
import type { IrClause, IrVillain, IrVillainAct } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { objectSelectorOf, playerSelectorOf } from './nouns';
import type { LowerContext, Lowering, LowerResult } from './types';

const CHOSEN: PlayerSelector = { kind: 'chosenPlayer' };
const PICK = 'villain';
const PICKED: ObjectSelector = { kind: 'chosen', id: PICK };
const MOVED: ObjectSelector = { kind: 'moved' };

/** How another clause is lowered (`lowerClause`, passed in: `effects.ts` imports this file). */
type LowerOne = (clause: IrClause, ctx: LowerContext) => LowerResult<Effects>;

/** The effects of one option, in order. */
function effectsOf(
  lowerOne: LowerOne,
  act: IrVillainAct,
  clause: IrClause,
  ctx: LowerContext,
): LowerResult<readonly Effect[]> {
  const ok = (...value: readonly Effect[]): LowerResult<readonly Effect[]> => ({
    ok: true,
    value,
    rule: clause.rule,
  });
  switch (act.kind) {
    case 'sacrificeCreature':
      return ok({
        kind: 'sacrifice',
        objects: { kind: 'choose', filter: { types: ['creature'] } },
        player: CHOSEN,
      });
    case 'createToken': {
      const made: Effect[] = [];
      for (const inner of act.clauses) {
        const lowered = lowerOne(inner, ctx);
        if (!lowered.ok) return lowered;
        made.push(...lowered.value);
      }
      return ok(...made);
    }
    case 'youDraw':
      return ok({ kind: 'draw', player: { kind: 'you' }, count: 1 });
    case 'theyDiscard':
      return ok({ kind: 'discard', player: CHOSEN, count: act.count });
    case 'discardHandDrawLess':
      return ok(
        { kind: 'discard', player: CHOSEN, count: 0, hand: true },
        {
          kind: 'draw',
          player: CHOSEN,
          count: { kind: 'minus', of: { kind: 'thisWay', what: 'discarded' }, by: 1 },
        },
      );
    case 'damageHandSize':
      return ok({
        kind: 'dealDamage',
        to: CHOSEN,
        amount: { kind: 'cardsInHandOfAffected' },
      });
    case 'castFromHand':
      return ok({
        kind: 'castFree',
        objects: {
          kind: 'choose',
          filter: { zone: 'hand', controller: 'you', notTypes: ['land'] },
        },
      });
    case 'destroyAllOfType':
      return ok(
        {
          kind: 'destroy',
          objects: {
            kind: 'each',
            filter: { zone: 'battlefield', types: ['creature'], subtypes: [act.subtype] },
          },
        },
        {
          kind: 'loseLife',
          player: { kind: 'eachOpponent' },
          amount: {
            kind: 'diedThisTurn',
            types: ['creature'],
            controller: 'any',
            subtype: act.subtype,
            stat: 'power',
          },
        },
      );
    case 'destroyAllNotOfType':
      return ok({
        kind: 'destroy',
        objects: {
          kind: 'each',
          filter: { zone: 'battlefield', types: ['creature'], notSubtypes: [act.subtype] },
        },
      });
    case 'exileUntilNonlandMayCast':
      return ok(
        {
          kind: 'exileUntilFound',
          players: CHOSEN,
          filter: { notTypes: ['land'] },
          onlyFound: true,
        },
        { kind: 'castFree', objects: { kind: 'moved' } },
      );
    case 'exileTopDamageManaValue':
      return ok(
        { kind: 'exileTop', from: CHOSEN, count: act.count },
        { kind: 'dealDamage', to: CHOSEN, amount: { kind: 'movedTotal', stat: 'manaValue' } },
      );
    case 'gainControlAttacking':
      // "That player" is the defending player (the header of the only card that has this option), so their creatures are read as the defending player's.
      return ok(
        {
          kind: 'chooseObjects',
          id: PICK,
          filter: { zone: 'battlefield', types: ['creature'], controller: 'defendingPlayer' },
          count: 1,
          exactly: true,
        },
        { kind: 'gainControl', objects: PICKED, duration: 'untilEndOfTurn' },
        { kind: 'tap', objects: PICKED },
        { kind: 'enterAttacking', objects: { kind: 'chosen', id: PICK } },
      );
    case 'loseLife':
      return ok({ kind: 'loseLife', player: CHOSEN, amount: act.count });
    case 'shuffleAnotherCreature':
      return ok(
        {
          kind: 'chooseObjects',
          id: PICK,
          filter: { zone: 'battlefield', types: ['creature'], owner: CHOSEN },
          count: 1,
          exactly: true,
          chooser: CHOSEN,
        },
        { kind: 'moveToZone', objects: PICKED, to: 'library' },
        { kind: 'shuffle', player: CHOSEN },
      );
    case 'becomesHuman':
      return ok(
        {
          kind: 'setTypes',
          objects: MOVED,
          types: ['creature'],
          subtypes: ['Human'],
          basePt: { power: 1, toughness: 1 },
          duration: 'permanent',
        },
        { kind: 'setColors', objects: MOVED, colors: ['W'], duration: 'permanent' },
        { kind: 'loseAllAbilities', objects: MOVED, duration: 'permanent' },
      );
    case 'artifactCreaturesDamage':
      // CR 120.3: each artifact creature is the source of its own damage.
      return ok({
        kind: 'dealDamageFromEach',
        sources: {
          kind: 'each',
          filter: { zone: 'battlefield', types: ['artifact', 'creature'], controller: 'you' },
        },
        to: { kind: 'chosenPlayer' },
        amount: 1,
      });
    case 'youDrawChaos':
      // CR 311.7, 901.9b: with no planar deck there is no chaos ability to trigger; the `planechase` effect is that instruction.
      return ok(
        { kind: 'draw', player: { kind: 'you' }, count: 1 },
        { kind: 'planechase', action: 'chaosEnsues' },
      );
    case 'copyToken':
      return ok({
        kind: 'createToken',
        token: { kind: 'copyOf', object: { kind: 'moved' } },
        count: 1,
      });
  }
}

function optionsOf(
  lowerOne: LowerOne,
  villain: IrVillain,
  clause: IrClause,
  ctx: LowerContext,
): LowerResult<readonly InlineChoice[]> {
  const options: InlineChoice[] = [];
  for (const option of villain.options) {
    const made = effectsOf(lowerOne, option.act, clause, ctx);
    if (!made.ok) return made;
    const [first] = made.value;
    if (first === undefined) return failure(clause);
    const name = ctx.selfName || ctx.cardName;
    options.push({
      label: name === '' ? option.label : option.label.split('~').join(name),
      effect: made.value.length === 1 ? first : { kind: 'sequence', effects: [...made.value] },
    });
  }
  return { ok: true, value: options, rule: clause.rule };
}

const villainousChoice = (lowerOne: LowerOne): Lowering<IrClause, Effects> => ({
  head: 'villain',
  id: 'lower.villainous-choice',
  needs: ['effect:villainousChoice'],
  lower(clause, ctx) {
    const villain = arg(clause, 'villain');
    if (villain?.kind !== 'villain') return failure(clause);
    const who = arg(clause, 'who');
    const shuffled = arg(clause, 'shuffled');
    const before: Effect[] = [];
    let players: PlayerSelector | undefined;
    let forEach: ObjectSelector | undefined;
    if (shuffled !== undefined) {
      if (shuffled.kind !== 'noun' || shuffled.det !== 'target') return failure(clause);
      const target = objectSelectorOf(shuffled, ctx, {});
      if (!target.ok) return target;
      if (target.value.kind !== 'target') return failure(clause);
      const owner = { kind: 'ownerOf', of: target.value } as const;
      before.push(
        { kind: 'moveToZone', objects: target.value, to: 'library' },
        { kind: 'shuffle', player: owner },
      );
      players = owner;
    } else if (villain.perTarget === true) {
      if (who?.kind !== 'noun' || who.det !== 'target') return failure(clause);
      const targets = objectSelectorOf(who, ctx, {});
      if (!targets.ok) return targets;
      forEach = targets.value;
    } else if (villain.lostAtLeast !== undefined) {
      players = {
        kind: 'lostLifeThisTurn',
        of: { kind: 'eachOpponent' },
        atLeast: villain.lostAtLeast,
      };
    } else if (villain.chooseMostLife === true) {
      before.push({ kind: 'choosePlayer', among: 'opponentMostLife' });
      players = CHOSEN;
    } else {
      if (who?.kind !== 'noun') return failure(clause);
      if (
        villain.options.some((o) => o.act.kind === 'gainControlAttacking') &&
        who.det !== 'defendingPlayer'
      ) {
        return failure(clause);
      }
      const seats = playerSelectorOf(who, ctx);
      if (!seats.ok) return seats;
      players = seats.value;
    }
    const options = optionsOf(lowerOne, villain, clause, ctx);
    if (!options.ok) return options;
    const effect: Effect = {
      kind: 'villainousChoice',
      ...(players === undefined ? {} : { players }),
      ...(forEach === undefined ? {} : { forEach }),
      options: [...options.value],
    };
    return { ok: true, value: [...before, effect], rule: clause.rule };
  },
});

export const villainousLowerings = (lowerOne: LowerOne) => [villainousChoice(lowerOne)];
