// Validation of the nodes of D-092: amounts that read a target (`powerOf`, `manaValueOf`),
// `createToken.controller`, `search.player` and `optional`, `ObjectFilter.owner`, a target of
// `counterUnlessPays`, and the `choose` selector of `moveToZone`. A node is well-formed
// (validateCardStructure) and executable (validateCard) only as the engine runs it.
import { describe, expect, test } from 'vitest';
import {
  type CardDefinition,
  type Effect,
  type ObjectFilter,
  type PlayerSelector,
  SUPPORTED_FEATURES,
  type TargetSpec,
  validateCard,
  validateCardStructure,
} from '../src/index';
import { matchesFilterWith } from '../src/rules/filter-match';
import { singleFaceCard } from './dsl-helpers';

const T1 = { kind: 'target', id: 't1' } as const;
const CREATURE: TargetSpec = {
  id: 't1',
  what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
};
const PLAYER: TargetSpec = { id: 't1', what: { kind: 'player', filter: 'any' } };
const SPELL: TargetSpec = {
  id: 't1',
  what: { kind: 'object', filter: { zone: 'stack', stackKind: 'spell' } },
};

function sorcery(effect: Effect, targets?: readonly TargetSpec[]): CardDefinition {
  return singleFaceCard({
    name: 'SYNTHETIC Validation Probe',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: '',
    spell: { ...(targets === undefined ? {} : { targets }), effect },
  });
}
const structural = (e: Effect, targets?: readonly TargetSpec[]) =>
  validateCardStructure(sorcery(e, targets)).map((i) => `${i.path}: ${i.message}`);
const runnable = (e: Effect, targets?: readonly TargetSpec[]) =>
  validateCard(sorcery(e, targets)).map((i) => `${i.path}: ${i.message}`);
const at = (path: string) => `faces[0].spell.effect${path}`;

describe('amounts that read an object', () => {
  const gain = (amount: unknown): Effect =>
    ({ kind: 'gainLife', player: { kind: 'you' }, amount }) as Effect;

  test('power and mana value of a declared target are runnable', () => {
    for (const kind of ['powerOf', 'manaValueOf']) {
      expect(runnable(gain({ kind, of: T1 }), [CREATURE]), kind).toEqual([]);
    }
  });

  test('an undeclared target, or a player target, is refused', () => {
    expect(structural(gain({ kind: 'manaValueOf', of: T1 }))).toEqual([
      `${at('.amount.of')}: target "t1" is not declared on this ability or spell mode`,
    ]);
    expect(structural(gain({ kind: 'powerOf', of: T1 }), [PLAYER])).toEqual([
      `${at('.amount.of')}: target "t1" is a player but an object is required here`,
    ]);
  });

  test('the features list them', () => {
    expect(SUPPORTED_FEATURES.amountKinds).toEqual([
      'number',
      'x',
      'powerOf',
      'basePowerOf',
      'manaValueOf',
      'colorsOf',
      // D-151: "the difference" (Discover).
      'shortfall',
      // CR 122.1, 107.1b: "the difference" between nine and a player's poison counters (Vraska, Betrayal's Sting).
      'poisonShortfall',
      'countOf',
      'timesKicked',
      'timesSquadPaid',
      // CR 702.140c, 730.2: the number of times a creature has mutated.
      'timesMutated',
      // D-183: "the amount of mana spent to cast it".
      'manaSpent',
      'times',
      'lifeLostThisWay',
      'lifeLostThisTurn',
      // Issue 101: the creatures attacking the player a loseLife affects.
      'attackersOfAffected',
      // CR 402.1: the cards in that player's hand, read for each player a dealDamage hurts.
      'cardsInHandOfAffected',
      // CR 109.4: the permanents of that player, read for each player a dealDamage hurts.
      'permanentsOfAffected',
      'lifeGainedThisTurn',
      // CR 119.3 (Betor): the controller's own life lost this turn.
      'controllerLifeLostThisTurn',
      'opponentsLifeLostThisTurn',
      // CR 119.1, 903.7 (Shadow of Mortality): how far the controller's life is below the starting life total.
      'lifeBelowStarting',
      'lifeGainedOrLostThisTurn',
      // Limit Break deck: an amount worked out as the spell is cast (Lifestream's Blessing).
      'asCast',
      'enteredThisTurn',
      'diedThisTurn',
      // D-131.
      'toughnessOf',
      'countersOn',
      'aggregate',
      // Issue 337: "the greatest power among those creatures" of an attack batch trigger.
      'attackersGreatestPower',
      // Vulpine Harvester: "their total power" of an attack batch trigger.
      'attackersTotalPower',
      // Shadowgrange Archfiend: "the greatest power among creatures sacrificed this way".
      'greatestAmongSacrificed',
      'devotion',
      'commanderColors',
      'commanderManaValue',
      'commanderCasts',
      'lifeTotalOf',
      // CR 119.7: the difference between two players' life totals (Profane Transfusion).
      'lifeTotalDifference',
      'greatestLifeTotal',
      'cardsInLibraryOf',
      'damageDealtToThisTurn',
      'greatestCountOfAnOpponent',
      'playerCount',
      // D-179: "for each color among permanents you control".
      'colorsAmong',
      // CR 613.4c: "the greatest power among creature cards in your graveyard" (a static ability's +X/+0).
      'greatestPowerAmong',
      'linkedExilePower',
      'linkedExileCreaturePt',
      'linkedExileManaValue',
      'linkedExileNameCount',
      // CR 202.3, 613.4c: "the greatest mana value among artifacts you control" (a static ability's +X/+0).
      'greatestManaValueAmong',
      'countersAmong',
      // D-518: "the number of card types among cards in your graveyard".
      'cardTypesAmong',
      'differentManaValuesAmong',
      'differentNamesAmong',
      'differentPowersAmong',
      'creatureTypesAmong',
      'planeswalkerTypesAmong',
      // CR 205.3i (Domain): "for each basic land type among lands you control".
      'basicLandTypesAmong',
      // Issue 171 (Storm of Forms): "for each kind of counter among permanents you control".
      'counterKindsAmong',
      'eachKindCount',
      // CR 205.3m (Skemfar Shadowsage): the greatest number of creatures you control that share a creature type.
      'greatestSharedCreatureType',
      'timesAttacked',
      // CR 205.3m (Coat of Arms): "for each other creature that shares a creature type with it".
      'sharedCreatureTypes',
      // CR 105.2 (Knight of New Alara): "for each of its colors".
      'colorsOfAffected',
      // CR 201.2 (Mirror Box): the other creatures with the name of the permanent affected.
      'sameNameAsAffected',
      // CR 402.1 (Righteous Authority): "for each card in its controller's hand".
      'affectedControllerHandSize',
      // Issue 81 (Omnath): "for each unspent mana you have".
      'unspentMana',
      // Call for Unity: "for each unity counter on ~".
      'countersOnSource',
      'countersOnAffected',
      'attachedToAffected',
      // CR 119.1 (Anya): +3/+3 for each opponent whose life total is less than half their starting life total.
      'opponentsBelowHalfStartingLife',
      'playersLost',
      'graveyardsWithAtLeast',
      // CR 122.1: the poison counters of the opponents (Corrupting Influence deck).
      'opponentsPoisonCounters',
      'greatestCardsDrawnByAnOpponent',
      'affected',
      // CR 122.1: each creature by its own controller's poison counters (Phyresis Outbreak).
      'affectedControllerPoison',
      'half',
      'multiple',
      'minus',
      'sum',
      'extreme',
      // CR 608.2c (Jaws of Defeat): the positive gap between two amounts.
      'difference',
      // Mr. Foxglove (CR 107.1b): one amount less another.
      'subtract',
      'opponentCount',
      // CR 120.3 (Grothama, All-Devouring): the damage dealt to this permanent this turn by a player's sources.
      'damageToThisThisTurn',
      // Limit Break deck (Melee): the opponents attacked this combat.
      'opponentsAttackedThisCombat',
      'enlistedPower',
      'movedCount',
      'movedTotal',
      'opponentsWithMore',
      // Slithermuse: "the difference" between the chosen player's hand and yours.
      'chosenPlayerLead',
      'statGapToMost',
      'chosenValue',
      'thisWay',
      // D-133.
      'triggerDamage',
      // D-574: the number of targets on a spell that caused a cast trigger.
      'triggerTargetCount',
      // Quandrix Unlimited group E: the X of the spell that caused a cast trigger.
      'triggerSpellX',
      // Issue 81 (Shark Typhoon): the X of the cycling cost, in "when you cycle this card".
      'triggerCycleX',
      'triggerAttackerCount',
      'blockersOfTriggerSubject',
      'triggerDamagedPlayerCount',
      // CR 205.2a, 603.2c: "for each card type among those cards" of a batch trigger.
      'cardTypesAmongTriggerCards',
      // D-194: "the number of profit votes" (CR 701.38a).
      'votesFor',
      'highestSecretNumber',
      'votesReceived',
      'votesForObject',
      // D-450: "for each card you've drawn this turn" (CR 121.1).
      'cardsDrawnThisTurn',
      'diedBatchTotalPower',
      'cardsDiscardedThisTurn',
      'greatestDamageThisTurn',
      'creaturesAttackedThisTurn',
      'creaturesDealtCombatDamageThisTurn',
      'opponentsCombatDamagedThisTurn',
      'opponentsAttackedThisTurn',
      // CR 107.14 (Blaster Hulk): the energy paid or lost this turn.
      'energyPaidOrLostThisTurn',
      // CR 122.1: the experience counters a player has.
      'experienceCounters',
      'radCounters',
      'countersOnPlayers',
      'energyCounters',
      'damagedExcessThisTurn',
      'partySize',
      // CR 702.62b: the suspended cards of the controller.
      'suspendedCards',
      // CR 604.3 (Bell Borca): "the greatest number noted for it this turn".
      'greatestNoted',
      // D-638 (CR 601.2i): the instants and sorceries cast this turn.
      'spellsCastThisTurn',
      // D-646 (CR 202.3, 601.2i): the greatest mana value among the spells cast this turn.
      'greatestManaValueCast',
      'totalManaValueCast',
      // Issue 102: the cards put into your graveyard from your hand or library this turn.
      'cardsToGraveyardThisTurn',
      'sacrificedAsCost',
      'emergeSacrificedToughness',
      'casualtyPaid',
      'conspirePaid',
      // D-575: the cards selected for a spell's optional hand-exile cost.
      'exiledAsCost',
      // CR 608.2h: the card a spell's additional cost revealed from the hand.
      'revealedCard',
      'tappedAsCostPower',
      'countersRemovedAsCost',
      // Hylda group 3 (CR 107.3m): the X of the spell an enters trigger reads.
      'enteredX',
      // CR 701.37c (Death Kiss): the X of the monstrosity a becomes monstrous trigger reads.
      'monstrousX',
      // CR 702.37e (Bane of the Living): the X paid for the morph cost, in "when this creature is turned face up".
      'turnedUpX',
      'lifePaidAsEntered',
      // D-654: "for each Aura you controlled that was attached to it" (CR 603.10a).
      'aurasAttachedToTriggerSubject',
      'dieResult',
      'otherDieResult',
      'diceResultCount',
      'manaSpentOnAbility',
      'coinFlipsMade',
      'coinFlipsWon',
      'coinFlipsHeads',
      'coinFlipsLost',
      'chosenNumber',
    ]);
  });
});

test('a mana-value target limit may read life gained this turn', () => {
  const target: TargetSpec = {
    id: 't1',
    what: {
      kind: 'object',
      filter: {
        zone: 'graveyard',
        types: ['creature'],
        manaValueAtMost: { kind: 'lifeGainedThisTurn' },
      },
    },
  };
  expect(runnable({ kind: 'draw', player: { kind: 'you' }, count: 1 }, [target])).toEqual([]);
});

describe('cardsToGraveyardThisTurn.player (Cruel Calculations, CR 404.1)', () => {
  const draw = (player: PlayerSelector | undefined): Effect => ({
    kind: 'draw',
    player: { kind: 'you' },
    count: {
      kind: 'cardsToGraveyardThisTurn',
      from: ['library'],
      ...(player === undefined ? {} : { player }),
    },
  });

  test('a declared player target is runnable, and so is no player at all (the controller)', () => {
    expect(runnable(draw(T1), [PLAYER])).toEqual([]);
    expect(runnable(draw(undefined))).toEqual([]);
  });

  test('an undeclared target, a selector of several players and an unknown key are refused', () => {
    expect(structural(draw(T1))).toEqual([
      `${at('.count.player')}: target "t1" is not declared on this ability or spell mode`,
    ]);
    expect(structural(draw({ kind: 'eachOpponent' }))).toEqual([
      `${at('.count.player')}: cardsToGraveyardThisTurn reads one player: name a single player (a target, 'you', ...)`,
    ]);
  });
});

describe('createToken.controller and shuffle.player', () => {
  const token = (controller: unknown): Effect =>
    ({
      kind: 'createToken',
      token: { kind: 'preset', preset: 'Treasure' },
      count: 1,
      controller,
    }) as Effect;

  test('a controller selector is validated like any player selector', () => {
    expect(runnable(token({ kind: 'controllerOf', of: T1 }), [CREATURE])).toEqual([]);
    expect(runnable(token({ kind: 'target', id: 't1' }), [PLAYER])).toEqual([]);
    expect(structural(token({ kind: 'target', id: 't1' }), [CREATURE])).toEqual([
      `${at('.controller')}: target "t1" is an object but a player is required here`,
    ]);
    expect(structural(token({ kind: 'nobody' }))).toEqual([
      `${at('.controller')}: unknown player selector nobody`,
    ]);
  });
});

describe('ObjectFilter.owner', () => {
  const wipe = (filter: ObjectFilter): Effect => ({
    kind: 'exile',
    objects: { kind: 'each', filter },
  });

  test('the owner of an `each` selector may name a player target', () => {
    expect(
      runnable(wipe({ zone: 'graveyard', owner: { kind: 'target', id: 't1' } }), [PLAYER]),
    ).toEqual([]);
    expect(runnable(wipe({ zone: 'graveyard', owner: { kind: 'you' } }))).toEqual([]);
  });

  test('a target that is not a player is refused', () => {
    expect(
      structural(wipe({ zone: 'graveyard', owner: { kind: 'target', id: 't1' } }), [CREATURE]),
    ).toEqual([
      `${at('.objects.filter.owner')}: target "t1" is an object but a player is required here`,
    ]);
  });

  test('anywhere an effect cannot resolve it, owner is refused', () => {
    const message = (path: string) =>
      `${path}: owner is only read in the 'each' selector of an effect (not in a target slot, trigger, condition, static ability, search or cost)`;
    const owner = { kind: 'you' } as const;
    // A target slot.
    expect(
      structural({ kind: 'destroy', objects: T1 }, [
        { id: 't1', what: { kind: 'object', filter: { zone: 'graveyard', owner } } },
      ]),
    ).toEqual([message('faces[0].spell.targets[0].what.filter.owner')]);
    // A search filter.
    expect(
      structural({
        kind: 'search',
        player: { kind: 'you' },
        filter: { owner },
        max: 1,
        destinations: [{ zone: 'hand', count: 1 }],
        reveal: false,
        shuffle: true,
      }),
    ).toEqual([message(at('.filter.owner'))]);
    // A member of anyOf.
    expect(
      structural(wipe({ zone: 'graveyard', anyOf: [{ owner }, { types: ['land'] }] })),
    ).toEqual([message(at('.objects.filter.anyOf[0].owner'))]);
    // A sacrifice choice.
    expect(
      structural({ kind: 'sacrifice', objects: { kind: 'choose', filter: { owner } } }),
    ).toEqual([message(at('.objects.filter.owner'))]);
    // A prevention shield.
    expect(
      structural({
        kind: 'preventDamage',
        scope: 'all',
        amount: 'all',
        to: { kind: 'each', filter: { owner } },
        duration: 'untilEndOfTurn',
      }),
    ).toEqual([`${at('.to.filter.owner')}: a prevention shield does not read the owner of a card`]);
  });

  test('a filter whose owner was not resolved matches nothing (fails closed)', () => {
    const base = { types: ['creature'], supertypes: [], subtypes: [], colors: [] } as const;
    // Only the shape the filter code reads is needed: an object owned by seat 1 in a graveyard.
    const obj = { zone: 'graveyard', owner: 1, controller: 1, tapped: false, id: 'o1' } as never;
    const filter: ObjectFilter = { zone: 'graveyard', owner: { kind: 'you' } };
    const state = { continuousEffects: [] } as never;
    const ctx = { controller: 0, source: null } as const;
    expect(matchesFilterWith(state, obj, () => base, filter, ctx)).toBe(false);
    expect(matchesFilterWith(state, obj, () => base, filter, { ...ctx, owners: [0] })).toBe(false);
    expect(matchesFilterWith(state, obj, () => base, filter, { ...ctx, owners: [1] })).toBe(true);
    expect(matchesFilterWith(state, obj, () => base, { zone: 'graveyard' }, ctx)).toBe(true);
  });

  test('the features list ownerRef', () => {
    expect(SUPPORTED_FEATURES.selectorKinds).toContain('ownerRef');
  });
});

describe('counterUnlessPays with a target', () => {
  const counter = (objects: unknown): Effect =>
    ({
      kind: 'counterUnlessPays',
      objects,
      cost: [{ kind: 'mana', symbols: ['3'] }],
    }) as Effect;

  test('a declared target slot is runnable in a spell', () => {
    expect(runnable(counter(T1), [SPELL])).toEqual([]);
  });

  test('an undeclared target, this and "each" are refused', () => {
    expect(structural(counter(T1))).toEqual([
      `${at('.objects')}: target "t1" is not declared on this ability or spell mode`,
    ]);
    for (const objects of [{ kind: 'thisSpell' }, { kind: 'each', filter: {} }]) {
      expect(structural(counter(objects), [SPELL])).toEqual([
        `${at('.objects')}: counterUnlessPays names a target spell or ability, or the triggering one (triggerSubject)`,
      ]);
    }
  });
});

describe('moveToZone with choose', () => {
  const bounce = (objects: unknown, to = 'hand'): Effect =>
    ({ kind: 'moveToZone', objects, to }) as Effect;
  const land = { kind: 'choose', filter: { types: ['land'], controller: 'you' } };

  test('"a land you control" to the hand, graveyard or library is runnable', () => {
    for (const to of ['hand', 'graveyard', 'library']) {
      expect(runnable(bounce(land, to)), to).toEqual([]);
    }
    expect(runnable(bounce({ ...land, count: 2 }))).toEqual([]);
  });

  test('the filter must say "you control", look at the battlefield and ask for a positive count', () => {
    expect(structural(bounce({ kind: 'choose', filter: { types: ['land'] } }))).toEqual([
      `${at('.objects.filter.controller')}: a choice of what to move is among the permanents you control: set controller to 'you'`,
    ]);
    expect(
      structural(bounce({ kind: 'choose', filter: { types: ['land'], controller: 'opponent' } })),
    ).toEqual([
      `${at('.objects.filter.controller')}: a choice of what to move is among the permanents you control: set controller to 'you'`,
    ]);
    expect(
      structural(bounce({ kind: 'choose', filter: { zone: 'library', controller: 'you' } })),
    ).toEqual([
      `${at('.objects.filter.zone')}: only permanents on the battlefield, or cards in your hand or graveyard (D-139) or exiled with this permanent (D-207), can be chosen to move`,
    ]);
    expect(structural(bounce({ ...land, count: 0 }))).toEqual([
      `${at('.objects.count')}: count must be a positive integer`,
    ]);
  });

  test('onto the battlefield is refused', () => {
    expect(structural(bounce(land, 'battlefield'))).toEqual([
      `${at('.to')}: a chosen permanent cannot be moved onto the battlefield`,
    ]);
  });
});
