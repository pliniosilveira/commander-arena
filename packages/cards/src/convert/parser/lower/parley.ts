/**
 * Lowering of the Federation Fleet deck (group B), Ambassador K'Ehleyr: "each player reveals the top card of their library, then draws a card. For each nonland card revealed this way, put a
 * +1/+1 counter on ~." (CR 701.20a, 121.1, 608.2c, 122.1).
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { lowerFilter } from './nouns';
import type { LowerContext, Lowering, LowerResult } from './types';

/**
 * The engine's `revealTopBranches` of every player, one branch for the kind of card, whose `onMatch` puts a +1/+1 counter on the permanent (it runs once for each player whose card is of the
 * kind, as that player), and then a `draw` of one card for every player. The cards are all revealed before any is drawn: the card a player reveals stays on top of their library, and is the
 * one they draw (CR 701.20a).
 */
export const EACH_PLAYER_REVEALS_THEN_DRAWS: Lowering<IrClause, Effects> = {
  head: 'eachPlayerRevealsThenDraws',
  id: 'lower.each-player-reveals-then-draws',
  needs: ['effect:revealTopBranches', 'effect:draw', 'effect:addCounters', 'selector:eachPlayer'],
  lower(clause) {
    const what = arg(clause, 'what');
    if (what?.kind !== 'noun') return failure(clause);
    const filter = lowerFilter(what);
    if (!filter.ok) return filter;
    const blocked = missingFeatures(['selector:this']);
    if (blocked.length > 0) return failure(clause, blocked);
    const everyone = { kind: 'eachPlayer' } as const;
    const effects: Effect[] = [
      {
        kind: 'revealTopBranches',
        player: everyone,
        branches: [
          {
            ifMatches: filter.value,
            onMatch: {
              kind: 'addCounters',
              objects: { kind: 'this' },
              counter: '+1/+1',
              count: 1,
            },
          },
        ],
      },
      { kind: 'draw', player: everyone, count: 1 },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Each player reveals the top card of their library. For each nonland card revealed this way, you investigate. Then each player draws a card." (Innocuous Researcher, CR 701.20a, 701.16a,
 * 121.1): the engine's `revealTopBranches` of every player, one branch for the cards that are not lands, whose Clue the controller of the ability creates (`asController`: "you" is not the player
 * who revealed), and then a `draw` of one card for every player, after all the cards were revealed.
 */
export const EACH_PLAYER_REVEALS_INVESTIGATES_DRAWS: Lowering<IrClause, Effects> = {
  head: 'eachPlayerRevealsInvestigatesDraws',
  id: 'lower.each-player-reveals-investigates-draws',
  needs: ['effect:revealTopBranches', 'effect:draw', 'effect:createToken', 'selector:eachPlayer'],
  lower(clause) {
    const everyone = { kind: 'eachPlayer' } as const;
    const effects: Effect[] = [
      {
        kind: 'revealTopBranches',
        player: everyone,
        branches: [
          {
            ifMatches: { notTypes: ['land'] },
            onMatch: { kind: 'createToken', token: { kind: 'preset', preset: 'Clue' }, count: 1 },
            asController: true,
          },
        ],
      },
      { kind: 'draw', player: everyone, count: 1 },
    ];
    return { ok: true, value: effects, rule: clause.rule };
  },
};

/**
 * "Each player reveals the top card of their library. For each land card revealed this way, you create a 1/1 green and white Citizen creature token. Then creatures you control get +1/+1
 * until end of turn for each nonland card revealed this way. Then each player draws a card." (Phabine, Boss's Confidant, CR 701.20a, 111.1, 611.2a, 608.2c): the engine's `revealTopBranches` of
 * every player with two branches, done branch by branch (`byBranch`): the token the controller of the ability creates for each land card, then the +1/+1 until end of turn their creatures
 * (the tokens included) get for each card that was not a land (one effect for each); and then a `draw` of one card for every player, after all the cards were revealed.
 */
export function revealLandTokenNonlandPumpLowering(
  lowerToken: (clause: IrClause, ctx: LowerContext) => LowerResult<Effects>,
): Lowering<IrClause, Effects> {
  return {
    head: 'revealLandTokenNonlandPump',
    id: 'lower.reveal-land-token-nonland-pump',
    needs: ['effect:revealTopBranches', 'effect:createToken', 'effect:modifyPt', 'effect:draw'],
    lower(clause, ctx) {
      const token = arg(clause, 'token');
      if (token?.kind !== 'token') return failure(clause);
      const made = lowerToken({ ...clause, verb: 'createToken', args: { token } }, ctx);
      if (!made.ok) return made;
      const [only, ...rest] = made.value;
      if (only === undefined || rest.length > 0) return failure(clause);
      const everyone = { kind: 'eachPlayer' } as const;
      return {
        ok: true,
        value: [
          {
            kind: 'revealTopBranches',
            player: everyone,
            byBranch: true,
            branches: [
              { ifMatches: { types: ['land'] }, onMatch: only, asController: true },
              {
                ifMatches: { notTypes: ['land'] },
                onMatch: {
                  kind: 'modifyPt',
                  objects: {
                    kind: 'each',
                    filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
                  },
                  power: 1,
                  toughness: 1,
                  duration: 'untilEndOfTurn',
                },
                asController: true,
              },
            ],
          },
          { kind: 'draw', player: everyone, count: 1 },
        ],
        rule: clause.rule,
      };
    },
  };
}
