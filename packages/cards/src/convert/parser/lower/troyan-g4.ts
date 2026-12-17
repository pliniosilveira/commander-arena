/**
 * Lowerings of group 4 of the Troyan deck (issue 337): "reveal the top card of your library. You may cast it without paying its mana cost if it's a spell with lesser mana
 * value. If you don't cast it, put it into your hand." and "exile the top eight cards of your library. You may put a land card from among them onto the battlefield. Until end of
 * turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost."
 */
import type { Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { amountArg, arg, type Effects, failure } from './clauses';
import { type FeatureRef, missingFeatures } from './features';
import { lowerFilter, objectSelectorOf } from './nouns';
import type { Lowering } from './types';

/**
 * The engine's `revealTopCast`. "Lesser mana value" is lesser than that of the spell that caused the ability to trigger (CR 202.3, 608.2h: as it last was on the stack once it
 * is gone), so the limit is the mana value of the `triggerSubject`; the engine's validation refuses it in an ability whose trigger names no spell, so a card with another trigger
 * is dropped as a whole, never half run.
 */
export const REVEAL_TOP_CAST: Lowering<IrClause, Effects> = {
  head: 'revealTopCast',
  id: 'lower.reveal-top-cast',
  needs: ['effect:revealTopCast', 'amount:manaValueOf', 'selector:triggerSubject'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'revealTopCast',
        manaValueBelow: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
      },
    ],
    rule: clause.rule,
  }),
};

/**
 * "Reveal the top card of your library. If it's a creature card that shares a creature type with a creature you control, you may cast it without paying its mana cost. If you don't
 * cast it, put it on the bottom of your library." (CR 701.20a, 205.3m, 608.2g): the engine's `revealTopCast` with the filter of the card that may be cast and the bottom of the library
 * for the card that is not.
 */
export const REVEAL_TOP_CAST_SHARED_TYPE: Lowering<IrClause, Effects> = {
  head: 'revealTopCastSharedType',
  id: 'lower.reveal-top-cast-shared-type',
  needs: ['effect:revealTopCast', 'selector:sharesCreatureTypeWithControlled'],
  lower: (clause) => ({
    ok: true,
    value: [
      {
        kind: 'revealTopCast',
        ifMatches: { types: ['creature'], sharesCreatureTypeWith: 'controlled' },
        otherwiseTo: 'bottom',
      },
    ],
    rule: clause.rule,
  }),
};

/**
 * "Reveal the top card of your library. You may cast that card without paying its mana cost if that spell's mana value is equal to or less than the number of differently named lands you
 * control. If it's a land card, you may put it onto the battlefield tapped. If that card is still on top of your library, draw a card." (Commander Spock; CR 701.20a, 608.2g, 110.2a, 121.1):
 * the engine's `revealTopCast` with the limit as `manaValueAtMost`, a land card offered for the battlefield, tapped, and the draw of a card that is still on top.
 */
export const REVEAL_TOP_CAST_AT_MOST_LAND_DRAW: Lowering<IrClause, Effects> = {
  head: 'revealTopCastAtMostLandDraw',
  id: 'lower.reveal-top-cast-at-most-land-draw',
  needs: ['effect:revealTopCast'],
  lower(clause, ctx) {
    const limit = amountArg(clause, 'limit', ctx);
    if (!limit.ok) return limit;
    return {
      ok: true,
      value: [
        {
          kind: 'revealTopCast',
          manaValueAtMost: limit.value,
          landEntersTapped: true,
          otherwiseTo: 'draw',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Reveal the top card of your library. You may cast it without paying its mana cost if its mana value is odd. If you don't cast it, draw a card." (Yennett, Cryptic Sovereign; CR
 * 701.20a, 608.2g, 202.3, 121.1): the engine's `revealTopCast` with the card that may be cast described by an odd mana value, and the draw when it was not cast.
 */
export const REVEAL_TOP_CAST_ODD_DRAW: Lowering<IrClause, Effects> = {
  head: 'revealTopCastOddDraw',
  id: 'lower.reveal-top-cast-odd-draw',
  needs: ['effect:revealTopCast', 'selector:manaValueParity'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'revealTopCast', ifMatches: { manaValueParity: 'odd' }, otherwiseTo: 'draw' }],
    rule: clause.rule,
  }),
};

/**
 * "You may reveal the top card of your library. If you reveal a creature card this way, ~ becomes a copy of that card until end of turn, except it has flying." (Vesuvan Drifter; CR
 * 701.20a, 707.2, 707.9b, 613.2a): the engine's `may` of `revealTop` of your library whose `onMatch` is a `becomeCopy` of this permanent, of the card revealed, with flying added.
 */
export const REVEAL_TOP_BECOME_COPY: Lowering<IrClause, Effects> = {
  head: 'revealTopBecomeCopy',
  id: 'lower.reveal-top-become-copy',
  needs: ['effect:revealTop', 'effect:becomeCopy', 'selector:this', 'selector:moved'],
  // The words "you may" of the clause are the offer of the engine's `may` effect, which asks the question before the card is revealed.
  acceptsOptional: true,
  lower: (clause) => {
    const reveal: Effect = {
      kind: 'revealTop',
      player: { kind: 'you' },
      ifMatches: { types: ['creature'] },
      onMatch: {
        kind: 'becomeCopy',
        objects: { kind: 'this' },
        of: { kind: 'moved' },
        duration: 'untilEndOfTurn',
        abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
      },
    };
    return {
      ok: true,
      value: [clause.optional ? { kind: 'may', effect: reveal } : reveal],
      rule: clause.rule,
    };
  },
};

/**
 * "Until end of turn, for each nonland card type, you may cast a spell of that type from among the exiled cards without paying its mana cost" (CR 601.2, 118.9, 611.2a): the
 * engine's `mayCastEachType` of the cards the instruction before it exiled (`moved`). After any other instruction "the exiled cards" has nothing to mean and the clause is not
 * lowered.
 */
export const MAY_CAST_EACH_TYPE: Lowering<IrClause, Effects> = {
  head: 'mayCastEachType',
  id: 'lower.may-cast-each-type',
  needs: ['effect:mayCastEachType'],
  lower(clause, ctx) {
    if (ctx.exiled !== 'top') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'mayCastEachType', objects: { kind: 'moved' }, lasts: 'endOfTurn' }],
      rule: clause.rule,
    };
  },
};

/**
 * "You may put a land card from among them onto the battlefield" (CR 608.2c, 608.2d, 110.2a): the engine's `moveToZone` onto the battlefield of a `choose` selector over the
 * cards in exile (`fromMoved`: only the cards the exile before it moved) and `optional` ("you may"). The player who puts it controls it.
 */
export const PUT_FROM_AMONG_EXILED: Lowering<IrClause, Effects> = {
  head: 'putFromAmongExiled',
  id: 'lower.put-from-among-exiled',
  needs: ['effect:moveToZone', 'selector:choose', 'ability:chooseAmongMoved'],
  acceptsOptional: true,
  lower(clause, ctx) {
    const objects = arg(clause, 'objects');
    // "Them" is the cards of the exile right before: after any other instruction it names something this lowering does not know (CR 608.2c).
    if (objects?.kind !== 'noun' || ctx.exiled !== 'top' || objects.count !== undefined) {
      return failure(clause);
    }
    const filter = lowerFilter(objects);
    if (!filter.ok) return filter;
    // Xenagos, the Reveler (CR 608.2d): "any number of creature and/or land cards from among them": none, or as many as the player chooses.
    if (objects.anyNumber === true) {
      const blocked = missingFeatures(['selector:anyNumber']);
      if (blocked.length > 0) return failure(clause, blocked);
    }
    return {
      ok: true,
      value: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { ...filter.value, zone: 'exile', controller: 'you' },
            optional: true,
            fromMoved: true,
            ...(objects.anyNumber === true ? { anyNumber: true as const } : {}),
          },
          to: 'battlefield',
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Two target players exchange life totals. You create an X/X colorless Horror artifact creature token, where X is the difference between those players' life totals." (Profane
 * Transfusion; CR 119.7, 119.8, 111.4): one slot of exactly two target players, the engine's `exchangeLifeTotals` of them, then a `createToken` whose size is the `lifeTotalDifference`
 * of the same two, read after the exchange (the difference does not change by exchanging).
 */
export const EXCHANGE_LIFE_CREATE_HORROR: Lowering<IrClause, Effects> = {
  head: 'exchangeLifeCreateHorror',
  id: 'lower.exchange-life-create-horror',
  needs: [
    'effect:exchangeLifeTotals',
    'effect:createToken',
    'token:custom',
    'amount:lifeTotalDifference',
    'selector:target',
  ],
  lower: (clause, ctx) => {
    const id = `t${ctx.targets.length + 1}`;
    ctx.targets.push({ id, what: { kind: 'player', filter: 'any' }, min: 2, max: 2 });
    const players = { kind: 'target', id } as const;
    return {
      ok: true,
      value: [
        { kind: 'exchangeLifeTotals', players },
        {
          kind: 'createToken',
          token: {
            kind: 'custom',
            definition: {
              name: 'Horror',
              manaCost: null,
              supertypes: [],
              types: ['artifact', 'creature'],
              subtypes: ['Horror'],
              colors: [],
              power: 0,
              toughness: 0,
              loyalty: null,
              defense: null,
              oracleText: '',
              abilities: [],
            },
            ptAmount: { kind: 'lifeTotalDifference', players },
          },
          count: 1,
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Target opponent reveals a card at random from their hand. If it's an instant or sorcery card, exile it. You may cast it without paying its mana cost for as long as it remains exiled. At
 * the beginning of the next end step, if you haven't cast it, return it to its owner's hand." (Planeswalker's Mischief; CR 701.20a, 406.3, 118.9, 603.7c): one slot for the target
 * opponent and the engine's `revealRandomFromHand` whose `onMatch` exiles the card revealed, gives the controller the free cast of it while it stays exiled and returns it to its owner's
 * hand at the next end step.
 */
export const REVEAL_RANDOM_EXILE_CAST_OR_RETURN: Lowering<IrClause, Effects> = {
  head: 'revealRandomExileCastOrReturn',
  id: 'lower.reveal-random-exile-cast-or-return',
  needs: [
    'effect:revealRandomFromHand',
    'effect:exile',
    'effect:mayPlay',
    'effect:delayedTrigger',
    'effect:moveToZone',
    'selector:target',
    'selector:moved',
  ],
  lower: (clause, ctx) => {
    const id = `t${ctx.targets.length + 1}`;
    ctx.targets.push({ id, what: { kind: 'player', filter: 'opponent' } });
    return {
      ok: true,
      value: [
        {
          kind: 'revealRandomFromHand',
          player: { kind: 'target', id },
          ifMatches: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
          onMatch: {
            kind: 'sequence',
            effects: [
              { kind: 'exile', objects: { kind: 'moved' } },
              {
                kind: 'mayPlay',
                objects: { kind: 'moved' },
                free: true,
                castOnly: true,
                lasts: 'whileExiled',
              },
              {
                kind: 'delayedTrigger',
                at: { step: 'endStep', whose: 'each' },
                effect: { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' },
              },
            ],
          },
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose a card in your hand. That player guesses whether the card's mana value is greater than 4. If the player guessed wrong, you may cast the card without paying its mana cost."
 * (Master of Predicaments; CR 608.2d, 202.3, 608.2g, 118.9): the engine's `handCards` (the controller names a card of their hand), then a `chooseOne` the player the trigger is about makes: each
 * option is a guess and does the free cast of the card chosen (`castFree`, which the controller may decline) only when the card's mana value shows the guess wrong. Only in a trigger
 * with a player (`ctx.triggeredBody`): "that player" is the one it names.
 */
export const GUESS_MANA_VALUE_CAST: Lowering<IrClause, Effects> = {
  head: 'guessManaValueCast',
  id: 'lower.guess-mana-value-cast',
  needs: [
    'effect:handCards',
    'effect:chooseOne',
    'effect:castFree',
    'effect:conditional',
    'selector:triggerPlayer',
    'condition:objectMatches',
  ],
  lower: (clause, ctx) => {
    if (!ctx.triggeredBody) return failure(clause);
    const card = { kind: 'moved' } as const;
    const cast: Effect = { kind: 'castFree', objects: card, fromHand: true };
    const small = { kind: 'objectMatches', of: card, filter: { manaValueAtMost: 4 } } as const;
    return {
      ok: true,
      value: [
        {
          kind: 'handCards',
          player: { kind: 'you' },
          count: 1,
          filter: { zone: 'hand' },
        },
        {
          kind: 'chooseOne',
          chooser: { kind: 'triggerPlayer' },
          options: [
            // Guessed "greater than 4": wrong when the mana value is 4 or less.
            {
              label: 'Greater than 4',
              effect: { kind: 'conditional', condition: small, effect: cast },
            },
            // Guessed "not greater than 4": wrong when the mana value is 5 or more.
            {
              label: 'Not greater than 4',
              effect: {
                kind: 'conditional',
                condition: { kind: 'not', term: small },
                effect: cast,
              },
            },
          ],
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "That player chooses draw step, main phase, or combat phase. The player skips each instance of the chosen step or phase this turn." (Fatespinner; CR 614.10): the engine's `chooseOne`
 * made by the player the trigger is about, each option a `skipThisTurn`. Only in a triggered ability.
 */
export const PLAYER_CHOOSES_STEP_TO_SKIP: Lowering<IrClause, Effects> = {
  head: 'playerChoosesStepToSkip',
  id: 'lower.player-chooses-step-to-skip',
  needs: ['effect:chooseOne', 'effect:skipThisTurn', 'selector:triggerPlayer'],
  lower: (clause, ctx) => {
    if (!ctx.triggeredBody) return failure(clause);
    return {
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          chooser: { kind: 'triggerPlayer' },
          options: [
            { label: 'Draw step', effect: { kind: 'skipThisTurn', part: 'drawStep' } },
            { label: 'Main phase', effect: { kind: 'skipThisTurn', part: 'mainPhases' } },
            { label: 'Combat phase', effect: { kind: 'skipThisTurn', part: 'combatPhase' } },
          ],
        },
      ],
      rule: clause.rule,
    };
  },
};

/**
 * "Each player reveals the top card of their library. The player who reveals the card with the greatest mana value may change the target or targets. ..." (Psychic Battle; CR 115.7d,
 * 202.3): the engine's `revealTopHighestChangesTargets` of the spell or ability whose targets caused the trigger. Only in a trigger with a spell or ability as its subject.
 */
export const REVEAL_TOP_HIGHEST_CHANGES_TARGETS: Lowering<IrClause, Effects> = {
  head: 'revealTopHighestChangesTargets',
  id: 'lower.reveal-top-highest-changes-targets',
  needs: ['effect:revealTopHighestChangesTargets', 'selector:triggerSubject'],
  lower: (clause, ctx) => {
    if (!ctx.triggeredBody) return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'revealTopHighestChangesTargets', spell: { kind: 'triggerSubject' } }],
      rule: clause.rule,
    };
  },
};

/**
 * "Choose two target creatures. For as long as ~ remains on the battlefield, exchange the text boxes of those creatures." (Exchange of Words; CR 612.5, 613.1c): the engine's
 * `exchangeTextBoxes` of a target slot of two. Only in a triggered ability, whose permanent is the one the exchange lasts with.
 */
export const EXCHANGE_TEXT_BOXES: Lowering<IrClause, Effects> = {
  head: 'exchangeTextBoxes',
  id: 'lower.exchange-text-boxes',
  needs: ['effect:exchangeTextBoxes', 'selector:target'],
  lower: (clause, ctx) => {
    const objects = arg(clause, 'objects');
    if (!ctx.triggeredBody || objects?.kind !== 'noun') return failure(clause);
    const selector = objectSelectorOf(objects, ctx);
    if (!selector.ok) return selector;
    if (selector.value.kind !== 'target') return failure(clause);
    return {
      ok: true,
      value: [{ kind: 'exchangeTextBoxes', objects: selector.value }],
      rule: clause.rule,
    };
  },
};

/** The three sectors of Space sculptor, each with the label the controller is shown. */
const SECTOR_OPTIONS = [
  { label: 'Alpha', sector: 'alpha' },
  { label: 'Beta', sector: 'beta' },
  { label: 'Gamma', sector: 'gamma' },
] as const;

/** "Creatures in each sector can be blocked this turn only by creatures in the same sector." (Space Beleren): the engine's `blockSameSector`. */
export const BLOCK_SAME_SECTOR: Lowering<IrClause, Effects> = {
  head: 'blockSameSector',
  id: 'lower.block-same-sector',
  needs: ['effect:blockSameSector'],
  lower: (clause) => ({
    ok: true,
    value: [{ kind: 'blockSameSector' }],
    rule: clause.rule,
  }),
};

/**
 * "Put a +1/+1 counter on each creature in the sector of your choice." and "Destroy all creatures in the sector of your choice." (Space Beleren): the engine's `chooseOne` between the three
 * sectors, each option acting on the creatures `sector` names (CR 608.2d: the sector is chosen as the ability resolves).
 */
function chosenSector(
  head: 'counterEachInChosenSector' | 'destroyAllInChosenSector',
  id: string,
  needs: readonly FeatureRef[],
): Lowering<IrClause, Effects> {
  return {
    head,
    id,
    needs: ['effect:chooseOne', ...needs],
    lower: (clause) => ({
      ok: true,
      value: [
        {
          kind: 'chooseOne',
          options: SECTOR_OPTIONS.map(({ label, sector }) => {
            const objects = {
              kind: 'each' as const,
              filter: { zone: 'battlefield' as const, types: ['creature' as const], sector },
            };
            return {
              label,
              effect:
                head === 'counterEachInChosenSector'
                  ? { kind: 'addCounters' as const, objects, counter: '+1/+1', count: 1 }
                  : { kind: 'destroy' as const, objects },
            };
          }),
        },
      ],
      rule: clause.rule,
    }),
  };
}

export const COUNTER_EACH_IN_CHOSEN_SECTOR = chosenSector(
  'counterEachInChosenSector',
  'lower.counter-each-in-chosen-sector',
  ['effect:addCounters'],
);
export const DESTROY_ALL_IN_CHOSEN_SECTOR = chosenSector(
  'destroyAllInChosenSector',
  'lower.destroy-all-in-chosen-sector',
  ['effect:destroy'],
);

export const TROYAN_G4_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  REVEAL_TOP_HIGHEST_CHANGES_TARGETS,
  GUESS_MANA_VALUE_CAST,
  PLAYER_CHOOSES_STEP_TO_SKIP,
  EXCHANGE_TEXT_BOXES,
  BLOCK_SAME_SECTOR,
  COUNTER_EACH_IN_CHOSEN_SECTOR,
  DESTROY_ALL_IN_CHOSEN_SECTOR,
  REVEAL_RANDOM_EXILE_CAST_OR_RETURN,
  EXCHANGE_LIFE_CREATE_HORROR,
  REVEAL_TOP_CAST,
  REVEAL_TOP_CAST_SHARED_TYPE,
  REVEAL_TOP_CAST_AT_MOST_LAND_DRAW,
  REVEAL_TOP_CAST_ODD_DRAW,
  REVEAL_TOP_BECOME_COPY,
  MAY_CAST_EACH_TYPE,
  PUT_FROM_AMONG_EXILED,
];

/** Features the lowerings of this file can name, for the dimension test. */
export const TROYAN_G4_NEEDS: readonly FeatureRef[] = [
  'effect:revealTopHighestChangesTargets',
  'effect:skipThisTurn',
  'effect:exchangeTextBoxes',
  'effect:blockSameSector',
  'effect:addCounters',
  'effect:destroy',
  'selector:triggerSubject',
  'effect:handCards',
  'effect:chooseOne',
  'effect:castFree',
  'effect:conditional',
  'selector:triggerPlayer',
  'condition:objectMatches',
  'effect:revealRandomFromHand',
  'effect:exile',
  'effect:mayPlay',
  'effect:delayedTrigger',
  'selector:moved',
  'effect:exchangeLifeTotals',
  'effect:createToken',
  'token:custom',
  'amount:lifeTotalDifference',
  'selector:target',
  'effect:revealTopCast',
  'selector:sharesCreatureTypeWithControlled',
  'selector:manaValueParity',
  'amount:manaValueOf',
  'selector:triggerSubject',
  'effect:mayCastEachType',
  'effect:moveToZone',
  'selector:choose',
  'ability:chooseAmongMoved',
];
