/** The wording of every trigger kind (D-108, D-111): examples, coverage of the engine's registry, no raw data. */
import {
  type CardDefinition,
  FIXTURE_CARDS,
  SUPPORTED_FEATURES,
  SYNTHETIC_CARDS,
  type Trigger,
} from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { filterPhrase, triggerWording } from '../src/game/trigger-text';
import { triggerGist } from '../src/ui/decisions/ability-label';

const ctx = { self: 'Pyre Hound' };
const say = (t: Trigger, c: { self: string; subtypes?: readonly string[] } = ctx) =>
  triggerWording(t, c);
const CREATURE_YOU = { types: ['creature'], controller: 'you' } as const;

describe('step triggers', () => {
  test.each([
    [
      { kind: 'step', step: 'beginCombat', whose: 'you' },
      'At the beginning of combat on your turn',
    ],
    [{ kind: 'step', step: 'beginCombat', whose: 'each' }, 'At the beginning of each combat'],
    [
      { kind: 'step', step: 'beginCombat', whose: 'opponent' },
      "At the beginning of combat on each opponent's turn",
    ],
    [
      { kind: 'step', step: 'upkeep', whose: 'opponent' },
      "At the beginning of each opponent's upkeep",
    ],
    [{ kind: 'upkeep', whose: 'you' }, 'At the beginning of your upkeep'],
    [{ kind: 'upkeep', whose: 'each' }, 'At the beginning of each upkeep'],
    [{ kind: 'endStep', whose: 'you' }, 'At the beginning of your end step'],
    [{ kind: 'step', step: 'draw', whose: 'you' }, 'At the beginning of your draw step'],
    [
      { kind: 'step', step: 'main1', whose: 'you' },
      'At the beginning of your precombat main phase',
    ],
    [
      { kind: 'step', step: 'main2', whose: 'you' },
      'At the beginning of your postcombat main phase',
    ],
    [
      { kind: 'step', step: 'combatEnd', whose: 'you' },
      'At the beginning of the end of combat on your turn',
    ],
    [{ kind: 'step', step: 'combatEnd', whose: 'each' }, 'At the beginning of each end of combat'],
  ] as [Trigger, string][])('%j', (trigger, words) => {
    expect(say(trigger)).toBe(words);
  });
});

describe('the other new kinds', () => {
  test.each([
    [{ kind: 'drawn', who: 'you' }, 'Whenever you draw a card'],
    [{ kind: 'drawn', who: 'opponent' }, 'Whenever an opponent draws a card'],
    [{ kind: 'drawn', who: 'any' }, 'Whenever a player draws a card'],
    [{ kind: 'drawn', who: 'you', nth: 2 }, 'Whenever you draw your second card each turn'],
    [
      { kind: 'drawn', who: 'opponent', nth: 2 },
      'Whenever an opponent draws their second card each turn',
    ],
    [
      { kind: 'dealsCombatDamage', what: CREATURE_YOU, to: 'player' },
      'Whenever a creature you control deals combat damage to a player',
    ],
    [
      { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'opponent' },
      'Whenever Pyre Hound deals combat damage to an opponent',
    ],
    [
      { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'creature' },
      'Whenever Pyre Hound deals combat damage to a creature',
    ],
    [
      { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'any' },
      'Whenever Pyre Hound deals combat damage',
    ],
    [
      { kind: 'dealsDamage', what: { kind: 'this' }, to: 'opponent' },
      'Whenever Pyre Hound deals damage to an opponent',
    ],
    // D-373: a player, or a planeswalker.
    [
      { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'playerOrPlaneswalker' },
      'Whenever Pyre Hound deals combat damage to a player or planeswalker',
    ],
    [
      { kind: 'dealsCombatDamage', what: CREATURE_YOU, to: 'playerOrPlaneswalker' },
      'Whenever a creature you control deals combat damage to a player or planeswalker',
    ],
    // D-374: cycling is discarding (CR 702.29a); "another" leaves out the card with the ability.
    [{ kind: 'discarded', who: 'you' }, 'Whenever you discard a card'],
    [
      { kind: 'discarded', who: 'you', filter: { notTypes: ['creature', 'land'] } },
      'Whenever you discard a noncreature, nonland card',
    ],
    [{ kind: 'cyclesCard', who: 'you' }, 'Whenever you cycle a card'],
    [
      { kind: 'tokenCreated', who: 'you', firstTimeEachTurn: true },
      'Whenever you create one or more tokens for the first time each turn',
    ],
    [
      { kind: 'cyclesCard', who: 'any', another: true, firstTimeEachTurn: true },
      'Whenever a player cycles another card for the first time each turn',
    ],
    // CR 701.20a (Inquisitor Eisenhorn): a reveal as the card is drawn; "an instant or sorcery card" is a disjunction of card types.
    [{ kind: 'revealsDrawn', who: 'you' }, 'Whenever you reveal a card this way'],
    [
      {
        kind: 'revealsDrawn',
        who: 'you',
        filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
      },
      'Whenever you reveal an instant or sorcery card this way',
    ],
    [{ kind: 'discarded', who: 'you', another: true }, 'Whenever you discard another card'],
    [
      { kind: 'leavesBattlefield', what: { kind: 'this' } },
      'Whenever Pyre Hound leaves the battlefield',
    ],
    [
      { kind: 'leavesBattlefield', what: { kind: 'this' }, to: 'exile' },
      'Whenever Pyre Hound leaves the battlefield and is put into exile',
    ],
    [
      { kind: 'leavesBattlefield', what: CREATURE_YOU, to: 'hand' },
      "Whenever a creature you control leaves the battlefield and is put into its owner's hand",
    ],
    [
      {
        kind: 'entersBattlefield',
        what: { types: ['creature'], power: { cmp: 'atLeast', value: 4 } },
      },
      'Whenever a creature with power 4 or greater enters',
    ],
    [
      { kind: 'dies', what: { types: ['creature'], other: true, controller: 'you' } },
      'Whenever another creature you control dies',
    ],
    [
      {
        kind: 'castSpell',
        filter: { stackKind: 'spell', manaValue: { cmp: 'atMost', value: 2 } },
        by: 'any',
      },
      'Whenever a player casts a spell with mana value 2 or less',
    ],
    [
      { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'opponent' },
      'Whenever an opponent casts a spell',
    ],
  ] as [Trigger, string][])('%j', (trigger, words) => {
    expect(say(trigger)).toBe(words);
  });

  test.each([
    [{ kind: 'blocks', what: { kind: 'this' } }, 'Whenever Pyre Hound blocks'],
    [{ kind: 'becomesBlocked', what: { kind: 'this' } }, 'Whenever Pyre Hound becomes blocked'],
    [
      { kind: 'becomesUnblocked', what: { kind: 'this' } },
      "Whenever Pyre Hound attacks and isn't blocked",
    ],
    [
      {
        kind: 'becomesBlockedBy',
        what: { kind: 'this' },
        by: { types: ['creature'], notKeywords: ['flanking'] },
      },
      'Whenever Pyre Hound becomes blocked by a creature without flanking',
    ],
    [{ kind: 'blocks', what: CREATURE_YOU }, 'Whenever a creature you control blocks'],
    [
      { kind: 'becomesBlocked', what: { types: ['creature'], controller: 'you', other: true } },
      'Whenever another creature you control becomes blocked',
    ],
    [
      { kind: 'attacks', what: { types: ['creature'], attacking: true } },
      'Whenever an attacking creature attacks',
    ],
  ] as [Trigger, string][])('keyword batch 2 (D-120): %j', (trigger, words) => {
    expect(say(trigger)).toBe(words);
  });

  test.each([
    [{ kind: 'turnedFaceUp', what: { kind: 'this' } }, 'Whenever Pyre Hound is turned face up'],
    [
      { kind: 'turnedFaceUp', what: { controller: 'you' } },
      'Whenever a permanent you control is turned face up',
    ],
    [{ kind: 'turnedFaceUp', what: {}, by: 'you' }, 'Whenever you turn a permanent face up'],
    [
      { kind: 'entersBattlefield', what: { ...CREATURE_YOU, facing: 'down' } },
      'Whenever a face-down creature you control enters',
    ],
  ] as [Trigger, string][])('turning a permanent face up (CR 701.40b): %j', (trigger, words) => {
    expect(say(trigger)).toBe(words);
  });

  test('filters of Mentor and Battle cry are said, not dropped', () => {
    const filter = { types: ['creature'], attacking: true, powerLessThanSource: true } as const;
    expect(filterPhrase(filter)).toBe(
      "an attacking creature with power less than this creature's power",
    );
  });

  test('the attached subject reads "equipped creature" for Equipment and "enchanted permanent" for an Aura', () => {
    const dies: Trigger = { kind: 'dies', what: { kind: 'attached' } };
    expect(say(dies, { self: 'Blade', subtypes: ['Equipment'] })).toBe(
      'Whenever equipped creature dies',
    );
    expect(say(dies, { self: 'Aura', subtypes: ['Aura'] })).toBe(
      'Whenever enchanted permanent dies',
    );
    // The source is not in view (it left): the words say only what is certain.
    expect(say(dies)).toBe('Whenever the permanent this is attached to dies');
  });

  test('whenever enchanted land is tapped for mana, said of the land the Aura is attached to', () => {
    const tapper: Trigger = {
      kind: 'tappedForMana',
      what: { types: ['land'], hostOfSource: true },
      by: 'tapper',
    };
    expect(say(tapper)).toBe('Whenever enchanted land is tapped for mana');
    // Any land a player taps, whoever controls it (CR 605.1b).
    expect(say({ ...tapper, what: { types: ['land'] } } as Trigger)).toBe(
      'Whenever a player taps a land for mana',
    );
    // A shape the words do not cover has no words: null, never a guess.
    expect(say({ ...tapper, mana: 'G', what: { types: ['land'] } } as Trigger)).toBeNull();
  });

  test('the final chapter ability of a Saga resolving (Narci, Fable Singer, CR 714.2d)', () => {
    expect(
      say({
        kind: 'finalChapterResolves',
        what: { subtypes: ['Saga'], controller: 'you' },
      } as Trigger),
    ).toBe('Whenever the final chapter ability of a Saga permanent you control resolves');
  });

  test('a shape the words do not cover gives null, never a guess', () => {
    expect(say({ kind: 'futureKind' } as unknown as Trigger)).toBeNull();
    const owned = { kind: 'dies', what: { owner: { kind: 'you' } } } as unknown as Trigger;
    expect(say(owned)).toBeNull();
  });
});

/** One trigger of every kind the engine supports; the record type makes a new kind a type error. */
const SAMPLES: Record<Trigger['kind'], Trigger> = {
  entersBattlefield: { kind: 'entersBattlefield', what: { kind: 'this' } },
  dies: { kind: 'dies', what: { kind: 'this' } },
  destroyedByEffect: { kind: 'destroyedByEffect', what: { kind: 'this' }, by: 'opponent' },
  countersSpell: { kind: 'countersSpell' },
  attacks: { kind: 'attacks', what: { kind: 'this' } },
  blocks: { kind: 'blocks', what: { kind: 'this' } },
  becomesBlocked: { kind: 'becomesBlocked', what: { kind: 'this' } },
  becomesUnblocked: { kind: 'becomesUnblocked', what: { kind: 'this' } },
  becomesBlockedBy: {
    kind: 'becomesBlockedBy',
    what: { kind: 'this' },
    by: { types: ['creature'], notKeywords: ['flanking'] },
  },
  castSpell: { kind: 'castSpell', filter: {}, by: 'you' },
  landfall: { kind: 'landfall' },
  cycled: { kind: 'cycled' },
  exerted: { kind: 'exerted' },
  enlists: { kind: 'enlists' },
  leftGraveyard: { kind: 'leftGraveyard', who: 'you' },
  exiledFromLibraryOrGraveyard: { kind: 'exiledFromLibraryOrGraveyard', who: 'you' },
  commanderToCommandZone: { kind: 'commanderToCommandZone', who: 'you' },
  exiledBatch: { kind: 'exiledBatch', fromYourHand: true, permanentsByYou: true },
  phasedOutBatch: { kind: 'phasedOutBatch' },
  putIntoGraveyard: { kind: 'putIntoGraveyard', who: 'you', from: 'anywhere' },
  ringTempted: { kind: 'ringTempted' },
  dungeonCompleted: { kind: 'dungeonCompleted' },
  expend: { kind: 'expend', amount: 4 },
  doorUnlocked: { kind: 'doorUnlocked', who: 'you', door: 'this' },
  roomFullyUnlocked: { kind: 'roomFullyUnlocked', who: 'you' },
  exploits: { kind: 'exploits' },
  creatureExploits: { kind: 'creatureExploits', who: 'you' },
  gainsControlOfThis: { kind: 'gainsControlOfThis' },
  losesControlOfThis: { kind: 'losesControlOfThis' },
  crimeCommitted: { kind: 'crimeCommitted', who: 'you' },
  proliferates: { kind: 'proliferates', who: 'you' },
  givesGift: { kind: 'givesGift', who: 'you' },
  tokenCreated: { kind: 'tokenCreated', who: 'you' },
  playsCard: { kind: 'playsCard', minCardTypes: 2 },
  activatesAbility: { kind: 'activatesAbility', who: 'you' },
  entersCausesTrigger: {
    kind: 'entersCausesTrigger',
    who: 'opponent',
    what: { types: ['creature'] },
  },
  attacksCausesTrigger: { kind: 'attacksCausesTrigger', who: 'you' },
  scries: { kind: 'scries', who: 'you' },
  ownShuffle: { kind: 'ownShuffle' },
  surveils: { kind: 'surveils', who: 'you' },
  searchesLibrary: { kind: 'searchesLibrary', who: 'opponent' },
  milled: { kind: 'milled', who: 'any', filter: { types: ['creature'] } },
  rollsHighest: { kind: 'rollsHighest', who: 'you' },
  rollsAtLeast: { kind: 'rollsAtLeast', who: 'you', min: 4 },
  rollsDice: { kind: 'rollsDice', who: 'you' },
  winsCoinFlip: { kind: 'winsCoinFlip', who: 'you' },
  removesCounterWhileExiled: { kind: 'removesCounterWhileExiled', counter: 'time' },
  winsClash: { kind: 'winsClash', who: 'you' },
  revealsDrawn: {
    kind: 'revealsDrawn',
    who: 'you',
    filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
  },
  becomesMonarch: { kind: 'becomesMonarch', who: 'you' },
  losesGame: { kind: 'losesGame', who: 'opponent' },
  votingFinished: { kind: 'votingFinished' },
  upkeep: { kind: 'upkeep', whose: 'you' },
  endStep: { kind: 'endStep', whose: 'each' },
  cleanupStep: { kind: 'cleanupStep' },
  step: { kind: 'step', step: 'beginCombat', whose: 'you' },
  drawn: { kind: 'drawn', who: 'you' },
  dealsCombatDamage: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
  dealsDamage: { kind: 'dealsDamage', what: { kind: 'this' }, to: 'opponent' },
  noncombatDamageDealt: { kind: 'noncombatDamageDealt', by: 'you', to: 'opponent' },
  sourceDealsDamage: { kind: 'sourceDealsDamage', by: 'you', another: true, exactly: 1 },
  dealtDamageToPlayer: { kind: 'dealtDamageToPlayer', who: 'you' },
  dealtDamage: { kind: 'dealtDamage', what: { kind: 'this' } },
  leavesBattlefield: { kind: 'leavesBattlefield', what: { kind: 'this' } },
  permanentSacrificed: { kind: 'permanentSacrificed', by: 'you' },
  becomesAttached: {
    kind: 'becomesAttached',
    what: { subtypes: ['Aura'], controller: 'you' },
    to: { types: ['creature'], controller: 'you' },
  },
  becomesUnattached: { kind: 'becomesUnattached' },
  becomesTapped: { kind: 'becomesTapped', what: { kind: 'this' } },
  becomesUntapped: { kind: 'becomesUntapped', what: { kind: 'this' } },
  becomesMonstrous: { kind: 'becomesMonstrous', what: { kind: 'this' } },
  becomesRenowned: { kind: 'becomesRenowned', what: { kind: 'this' } },
  becomesCrewed: { kind: 'becomesCrewed', what: { kind: 'this' } },
  transforms: { kind: 'transforms', what: { kind: 'this' } },
  mutates: { kind: 'mutates', what: { kind: 'this' } },
  explores: { kind: 'explores', what: { kind: 'this' } },
  fights: { kind: 'fights', what: { kind: 'this' } },
  connives: { kind: 'connives', what: { kind: 'this' } },
  evolves: { kind: 'evolves', what: { kind: 'this' } },
  turnedFaceUp: { kind: 'turnedFaceUp', what: { kind: 'this' } },
  discarded: { kind: 'discarded', who: 'you' },
  cyclesCard: { kind: 'cyclesCard', who: 'you' },
  diesBatch: { kind: 'diesBatch', what: { types: ['creature'], controller: 'you', other: true } },
  entersBatch: { kind: 'entersBatch', what: { token: true, controller: 'you' } },
  leavesBatch: { kind: 'leavesBatch', what: { types: ['artifact'], controller: 'you' } },
  becomesTarget: { kind: 'becomesTarget', what: { kind: 'this' }, by: 'opponent' },
  chapter: { kind: 'chapter', from: 1, to: 2 },
  finalChapterResolves: {
    kind: 'finalChapterResolves',
    what: { subtypes: ['Saga'], controller: 'you' },
  },
  classLevel: { kind: 'classLevel', level: 3 },
  combatDamageBatch: {
    kind: 'combatDamageBatch',
    what: { types: ['creature'], controller: 'you' },
    to: 'player',
  },
  damageBatch: {
    kind: 'damageBatch',
    what: { subtypes: ['Pirate'], controller: 'you' },
    to: 'opponents',
  },
  lifeGained: { kind: 'lifeGained', who: 'you', firstEachTurn: true },
  investigated: { kind: 'investigated', who: 'you', firstEachTurn: true },
  energyGained: { kind: 'energyGained', who: 'you', duringTurn: 'you' },
  lifeLost: { kind: 'lifeLost', who: 'you', firstEachTurn: true },
  countersPut: { kind: 'countersPut', by: 'you' },
  countersAdded: { kind: 'countersAdded', what: { kind: 'this' }, counter: '+1/+1', by: 'you' },
  lastCounterRemoved: { kind: 'lastCounterRemoved', what: { kind: 'this' }, counter: 'time' },
  countersRemoved: { kind: 'countersRemoved', what: { kind: 'this' }, counter: 'time' },
  attackBatch: { kind: 'attackBatch', who: 'you', atLeast: 2 },
  playerAttacksOpponent: { kind: 'playerAttacksOpponent' },
  choosesTargets: { kind: 'choosesTargets' },
  damageToPlayerPrevented: { kind: 'damageToPlayerPrevented', who: 'you' },
  unblockedAttackBatch: { kind: 'unblockedAttackBatch', who: 'opponent' },
  tappedForMana: {
    kind: 'tappedForMana',
    what: { types: ['creature'], controller: 'you' },
    by: 'you',
  },
  tapsForMana: { kind: 'tapsForMana', who: 'opponent', what: { types: ['artifact'] } },
  state: {
    kind: 'state',
    condition: {
      kind: 'amountIs',
      amount: { kind: 'countersOn', of: { kind: 'this' }, counter: 'page' },
      compare: { cmp: 'atLeast', value: 4 },
    },
  },
};

const RAW = /undefined|null|\[object|"kind"|NaN/;

describe('coverage', () => {
  test('every trigger kind of the engine feature registry has wording', () => {
    for (const kind of SUPPORTED_FEATURES.triggerKinds) {
      const sample = SAMPLES[kind];
      expect(sample, `a sample for ${kind}`).toBeDefined();
      const words = triggerWording(sample, ctx);
      expect(words, kind).not.toBeNull();
      expect(words ?? '', kind).not.toMatch(RAW);
      expect(words, kind).toMatch(/^[A-Z]/);
    }
  });

  test('every triggered ability of every fixture card has wording and a gist with no raw data', () => {
    const cards: CardDefinition[] = [
      ...Object.values(FIXTURE_CARDS),
      ...Object.values(SYNTHETIC_CARDS),
    ];
    let checked = 0;
    for (const card of cards) {
      for (const face of card.faces) {
        for (const ability of face.abilities) {
          if (ability.kind !== 'triggered') continue;
          const words = triggerWording(ability.trigger, { self: card.name });
          expect(words, `${card.name}: ${JSON.stringify(ability.trigger)}`).not.toBeNull();
          expect(words ?? '', card.name).not.toMatch(RAW);
          const gist = triggerGist(ability, undefined);
          expect(gist, card.name).not.toMatch(RAW);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe('spells with {X} in their mana cost (Quandrix Unlimited group E)', () => {
  const xSpell = { stackKind: 'spell', xInManaCost: true } as const;

  test('a cast trigger on a spell with {X} in its mana cost', () => {
    expect(triggerWording({ kind: 'castSpell', filter: xSpell, by: 'you' }, ctx)).toBe(
      'Whenever you cast a spell with {X} in its mana cost',
    );
  });

  test('"your first spell with {X} in its mana cost each turn"', () => {
    expect(
      triggerWording(
        { kind: 'castSpell', filter: { ...xSpell, firstXSpellThisTurn: true }, by: 'you' },
        ctx,
      ),
    ).toBe('Whenever you cast your first spell with {X} in its mana cost each turn');
  });

  test('a first spell with more words than that is not said (it would leave something out)', () => {
    expect(
      triggerWording(
        {
          kind: 'castSpell',
          filter: { ...xSpell, firstXSpellThisTurn: true, types: ['creature'] },
          by: 'you',
        },
        ctx,
      ),
    ).toBeNull();
  });
});

describe('"Whenever you attack the player who has the initiative" (Loot Dispute, CR 726.1)', () => {
  test('is said as it is, and the dungeon trigger too', () => {
    expect(
      triggerWording(
        { kind: 'attackBatch', who: 'you', atLeast: 1, attackedInitiativeHolder: true },
        ctx,
      ),
    ).toBe('Whenever you attack the player who has the initiative');
    expect(triggerWording({ kind: 'dungeonCompleted' }, ctx)).toBe(
      'Whenever you complete a dungeon',
    );
    expect(triggerWording({ kind: 'expend', amount: 6 }, ctx)).toBe('Whenever you expend 6');
  });
});

describe('"Whenever a player attacks you" (Mirkwood Trapper, CR 508.1b)', () => {
  test('is said as it is, not as an attack at anyone', () => {
    expect(
      triggerWording({ kind: 'attackBatch', who: 'any', atLeast: 1, attackedYou: true }, ctx),
    ).toBe('Whenever a player attacks you');
    expect(triggerWording({ kind: 'attackBatch', who: 'any', atLeast: 1 }, ctx)).toBe(
      'Whenever one or more creatures attack',
    );
  });
});

describe('sourceDealsDamage (CR 120.2, 603.2c)', () => {
  test('said with its source, color, amount and batch', () => {
    expect(
      say({ kind: 'sourceDealsDamage', by: 'you', another: true, exactly: 1 } as Trigger),
    ).toBe('Whenever another source you control deals exactly 1 damage to a permanent or player');
    expect(
      say({ kind: 'sourceDealsDamage', by: 'you', colors: ['R'], batch: true } as Trigger),
    ).toBe(
      'Whenever a red source you control deals damage to one or more permanents and/or players',
    );
  });
});
