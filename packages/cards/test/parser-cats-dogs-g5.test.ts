// The Raining Cats and Dogs deck, group 5: library and reveal effects. The lines are the real Oracle text of the acceptance cards of the golden corpus (Highcliff Felidar, Lurking Predators,
// Phabine, Boss's Confidant, Warp World), read through the whole pipeline; the others are near misses the grammar must not read. The engine runs what is lowered in
// packages/engine/test/scenario-xx-cats-dogs-g5.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, read } from './parser-p5-helpers';

const CITIZEN = {
  kind: 'custom',
  definition: {
    name: 'Citizen',
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: ['Citizen'],
    colors: ['G', 'W'],
    power: 1,
    toughness: 1,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [],
  },
};

describe('"For each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those creatures."', () => {
  test('the real line: the engine chooseOnePerOpponentDestroy of the greatest power', () => {
    expect(
      read(
        'When this creature enters, for each opponent, choose a creature with the greatest power among creatures that player controls. Destroy those creatures.',
        'creature',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'chooseOnePerOpponentDestroy',
          filter: { types: ['creature'] },
          greatest: 'power',
        },
      },
    ]);
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      'When this creature enters, for each opponent, choose a creature with the least power among creatures that player controls. Destroy those creatures.',
      'When this creature enters, for each opponent, choose a creature with the greatest toughness among creatures that player controls. Destroy those creatures.',
      'When this creature enters, for each player, choose a creature with the greatest power among creatures that player controls. Destroy those creatures.',
      'When this creature enters, for each opponent, choose a creature with the greatest power among creatures you control. Destroy those creatures.',
      'When this creature enters, for each opponent, choose a creature with the greatest power among creatures that player controls. Exile those creatures.',
    ]) {
      expect(read(text, 'creature').abilities, text).toEqual([]);
      expect(dropped(text, 'creature'), text).toBeDefined();
    }
  });
});

describe('"Whenever an opponent casts a spell, reveal the top card of your library. If it\'s a creature card, put it onto the battlefield. Otherwise, you may put that card on the bottom of your library."', () => {
  test('the real line: revealTop with the optional bottom for the other cards', () => {
    expect(
      read(
        "Whenever an opponent casts a spell, reveal the top card of your library. If it's a creature card, put it onto the battlefield. Otherwise, you may put that card on the bottom of your library.",
        'enchantment',
      ).abilities,
    ).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'opponent' },
        effect: {
          kind: 'revealTop',
          player: { kind: 'you' },
          ifMatches: { types: ['creature'] },
          to: 'battlefield',
          otherwiseTo: 'bottom',
          otherwiseOptional: true,
        },
      },
    ]);
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      "Whenever an opponent casts a spell, reveal the top card of your library. If it's a creature card, put it onto the battlefield. Otherwise, you may put that card on top of your library.",
      "Whenever an opponent casts a spell, reveal the top card of your library. If it's a creature card, put it onto the battlefield. Otherwise, put that card on the bottom of your library.",
      "Whenever an opponent casts a spell, reveal the top card of your library. If it's a creature card, put it onto the battlefield. Otherwise, you may put that card on the bottom of your library and draw a card.",
    ]) {
      expect(read(text, 'enchantment').abilities, text).toEqual([]);
      expect(dropped(text, 'enchantment'), text).toBeDefined();
    }
  });
});

describe('the parley that makes a Citizen for each land card revealed and pumps for each nonland card', () => {
  const real =
    'Parley — At the beginning of combat on your turn, each player reveals the top card of their library. For each land card revealed this way, you create a 1/1 green and white Citizen creature token. Then creatures you control get +1/+1 until end of turn for each nonland card revealed this way. Then each player draws a card.';

  test('the real line: revealTopBranches by branch, then a draw for every player', () => {
    expect(read(real, 'creature').abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'revealTopBranches',
              player: { kind: 'eachPlayer' },
              byBranch: true,
              branches: [
                {
                  ifMatches: { types: ['land'] },
                  onMatch: { kind: 'createToken', token: CITIZEN, count: 1 },
                  asController: true,
                },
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
            { kind: 'draw', player: { kind: 'eachPlayer' }, count: 1 },
          ],
        },
      },
    ]);
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      real.replace('+1/+1', '+2/+2'),
      real.replace('each nonland card', 'each land card'),
      real.replace('Then each player draws a card.', 'Then each player draws two cards.'),
      real.replace('each player reveals', 'each opponent reveals'),
      real.replace('Then each player draws a card.', ''),
    ]) {
      expect(read(text, 'creature').abilities, text).toEqual([]);
      expect(dropped(text, 'creature'), text).toBeDefined();
    }
  });
});

describe('"Each player shuffles all permanents they own into their library, then reveals that many cards..."', () => {
  const real =
    "Each player shuffles all permanents they own into their library, then reveals that many cards from the top of their library. Each player puts all artifact, creature, and land cards revealed this way onto the battlefield, then does the same for enchantment cards, then puts all cards revealed this way that weren't put onto the battlefield on the bottom of their library.";

  test('the real line: shuffleOwnedRevealPut with the two stages', () => {
    expect(read(real, 'sorcery').spell?.effect).toEqual({
      kind: 'shuffleOwnedRevealPut',
      players: { kind: 'eachPlayer' },
      stages: [
        { anyOf: [{ types: ['artifact'] }, { types: ['creature'] }, { types: ['land'] }] },
        { types: ['enchantment'] },
      ],
    });
  });

  test('near misses are dropped, never half read', () => {
    for (const text of [
      real
        .replace('each player shuffles', 'each opponent shuffles')
        .replace('Each player shuffles', 'Each opponent shuffles'),
      real.replace('all permanents', 'all creatures'),
      real.replace('that many cards', 'two cards'),
      real.replace('for enchantment cards', 'for land cards'),
      real.replace('on the bottom of their library', 'into their graveyard'),
      real.replace('then does the same for enchantment cards, ', ''),
    ]) {
      expect(read(text, 'sorcery').spell, text).toBeFalsy();
      expect(dropped(text, 'sorcery'), text).toBeDefined();
    }
  });
});
