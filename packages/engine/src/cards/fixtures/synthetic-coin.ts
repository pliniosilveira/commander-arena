/**
 * SYNTHETIC CARDS FOR FLIPPING A COIN. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the coin flip (CR 705): a creature that flips a coin when it enters (its controller calls heads or tails: the engine's
 * `chooseOne` of two `coinFlip` instructions, one for each call) and has "whenever you win a coin flip" and "whenever an opponent wins a coin flip"
 * triggers. Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text.
 */
import type { Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

/** "Flip a coin": the controller calls heads or tails, then the coin is flipped (CR 705.2). */
export const FLIP_A_COIN: Effect = {
  kind: 'chooseOne',
  options: [
    { label: 'Heads', effect: { kind: 'coinFlip', call: 'heads' } },
    { label: 'Tails', effect: { kind: 'coinFlip', call: 'tails' } },
  ],
};

export const SYNTHETIC_COIN_LIST: readonly CardDefinition[] = [
  // "When this creature enters, flip a coin. / Whenever you win a coin flip, you gain 3 life. / Whenever an opponent wins a coin flip, you lose 1 life."
  singleFace({
    name: 'SYNTHETIC Coin Gambler',
    manaCost: ['1', 'R'],
    types: ['creature'],
    subtypes: ['Human', 'Rogue'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'When this creature enters, flip a coin.\nWhenever you win a coin flip, you gain 3 life.\nWhenever an opponent wins a coin flip, you lose 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: FLIP_A_COIN,
      },
      {
        kind: 'triggered',
        trigger: { kind: 'winsCoinFlip', who: 'you' },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'winsCoinFlip', who: 'opponent' },
        effect: { kind: 'loseLife', player: { kind: 'you' }, amount: 1 },
      },
    ],
  }),
  // "When this creature enters, flip a coin." and nothing that watches: the flip by an opponent's creature.
  singleFace({
    name: 'SYNTHETIC Coin Tosser',
    manaCost: ['R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText: 'When this creature enters, flip a coin.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: FLIP_A_COIN,
      },
    ],
  }),
  // "When this creature enters, flip a coin. If you win the flip, you gain 5 life. If you lose the flip, you lose 2 life."
  singleFace({
    name: 'SYNTHETIC Coin Burner',
    manaCost: ['R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText:
      'When this creature enters, flip a coin. If you win the flip, you gain 5 life. If you lose the flip, you lose 2 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            FLIP_A_COIN,
            {
              kind: 'conditional',
              condition: { kind: 'coinFlipWon' },
              effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 5 },
            },
            {
              kind: 'conditional',
              condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
              effect: { kind: 'loseLife', player: { kind: 'you' }, amount: 2 },
            },
          ],
        },
      },
    ],
  }),
  // "When this creature enters, flip a coin until you lose a flip. / Whenever you win a coin flip, you gain 1 life."
  singleFace({
    name: 'SYNTHETIC Coin Streaker',
    manaCost: ['R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 1,
    toughness: 1,
    oracleText:
      'When this creature enters, flip a coin until you lose a flip.\nWhenever you win a coin flip, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'repeatWhile',
          effects: [FLIP_A_COIN],
          condition: { kind: 'coinFlipWon' },
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'winsCoinFlip', who: 'you' },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      },
    ],
  }),
  // "Whenever a player casts a spell, that player flips a coin. If they lose the flip, counter that spell."
  singleFace({
    name: 'SYNTHETIC Coin Warden',
    manaCost: ['3', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'Whenever a player casts a spell, that player flips a coin. If they lose the flip, counter that spell.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'any' },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'chooseOne',
              chooser: { kind: 'triggerPlayer' },
              options: [
                {
                  label: 'Heads',
                  effect: { kind: 'coinFlip', call: 'heads', player: { kind: 'triggerPlayer' } },
                },
                {
                  label: 'Tails',
                  effect: { kind: 'coinFlip', call: 'tails', player: { kind: 'triggerPlayer' } },
                },
              ],
            },
            {
              kind: 'conditional',
              condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
              effect: { kind: 'counter', objects: { kind: 'triggerSubject' } },
            },
          ],
        },
      },
    ],
  }),
  // "Whenever you cast an instant or sorcery spell, flip a coin. If you lose the flip, return that spell to its owner's hand. If you win the flip, copy that spell."
  singleFace({
    name: 'SYNTHETIC Coin Rewinder',
    manaCost: ['2', 'R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      "Whenever you cast an instant or sorcery spell, flip a coin. If you lose the flip, return that spell to its owner's hand. If you win the flip, copy that spell.",
    abilities: [
      {
        kind: 'triggered',
        trigger: {
          kind: 'castSpell',
          filter: {
            stackKind: 'spell',
            anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
          },
          by: 'you',
        },
        effect: {
          kind: 'sequence',
          effects: [
            FLIP_A_COIN,
            {
              kind: 'conditional',
              condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
              effect: { kind: 'moveToZone', objects: { kind: 'triggerSubject' }, to: 'hand' },
            },
            {
              kind: 'conditional',
              condition: { kind: 'coinFlipWon' },
              effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'no' },
            },
          ],
        },
      },
    ],
  }),
  // "If you would flip a coin, instead flip two coins and ignore one." (Krark's Thumb)
  singleFace({
    name: 'SYNTHETIC Coin Thumb',
    manaCost: ['2'],
    types: ['artifact'],
    subtypes: [],
    colors: [],
    colorIdentity: [],
    oracleText: 'If you would flip a coin, instead flip two coins and ignore one.',
    abilities: [{ kind: 'replacement', replacement: { kind: 'coinFlipTwice' } }],
  }),
  // "{1}, {T}: Flip a coin. If you win the flip, destroy target creature an opponent controls. If you lose the flip, destroy target creature you control unless you pay {1} and repeat this process." (Crooked Scales)
  singleFace({
    name: 'SYNTHETIC Coin Scales',
    manaCost: ['3'],
    types: ['artifact'],
    subtypes: [],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{1}, {T}: Flip a coin. If you win the flip, destroy target creature an opponent controls. If you lose the flip, destroy target creature you control unless you pay {1} and repeat this process.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
            },
          },
          {
            id: 't2',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
            },
          },
        ],
        effect: {
          kind: 'repeatable',
          effect: {
            kind: 'sequence',
            effects: [
              FLIP_A_COIN,
              {
                kind: 'conditional',
                condition: { kind: 'coinFlipWon' },
                effect: {
                  kind: 'destroy',
                  objects: { kind: 'target', id: 't1' },
                },
              },
              {
                kind: 'conditional',
                condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
                effect: {
                  kind: 'unlessPays',
                  player: { kind: 'you' },
                  cost: [{ kind: 'mana', symbols: ['1'] }],
                  effect: { kind: 'destroy', objects: { kind: 'target', id: 't2' } },
                  repeat: true,
                },
              },
            ],
          },
        },
      },
    ],
  }),
  // "When this creature enters, flip three coins. You gain 1 life for each coin that comes up heads. Take an extra turn after this one for each coin that comes up heads." (Ral Zarek)
  singleFace({
    name: 'SYNTHETIC Coin Counter',
    manaCost: ['2', 'R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'When this creature enters, flip three coins. You gain 1 life for each coin that comes up heads. Take an extra turn after this one for each coin that comes up heads.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'repeatWhile', effects: [{ kind: 'coinFlip' }], limit: 3 },
            { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'coinFlipsHeads' } },
            { kind: 'extraTurn', player: { kind: 'you' }, count: { kind: 'coinFlipsHeads' } },
          ],
        },
      },
    ],
  }),
  // "When this creature enters, choose a number between 1 and 5. Flip that many coins. For each flip you win, you gain 1 life. For each flip you lose, you lose 2 life." (Yusri)
  singleFace({
    name: 'SYNTHETIC Coin Numberer',
    manaCost: ['2', 'R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'When this creature enters, choose a number between 1 and 5. Flip that many coins. For each flip you win, you gain 1 life. For each flip you lose, you lose 2 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'chooseNumber', min: 1, max: 5 },
            { kind: 'repeatWhile', effects: [FLIP_A_COIN], limit: { kind: 'chosenNumber' } },
            { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'coinFlipsWon' } },
            {
              kind: 'loseLife',
              player: { kind: 'you' },
              amount: { kind: 'multiple', factor: 2, of: { kind: 'coinFlipsLost' } },
            },
          ],
        },
      },
    ],
  }),
  // "When this creature enters, choose a number between 1 and 5. Flip a coin that many times or until you lose a flip, whichever comes first. If you win all the flips, draw two cards for each flip." (Squee's Revenge)
  singleFace({
    name: 'SYNTHETIC Coin Chain',
    manaCost: ['2', 'R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'When this creature enters, choose a number between 1 and 5. Flip a coin that many times or until you lose a flip, whichever comes first. If you win all the flips, draw two cards for each flip.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'chooseNumber', min: 1, max: 5 },
            {
              kind: 'repeatWhile',
              effects: [FLIP_A_COIN],
              condition: { kind: 'coinFlipWon' },
              limit: { kind: 'chosenNumber' },
            },
            {
              kind: 'conditional',
              condition: { kind: 'coinFlipWon' },
              effect: {
                kind: 'draw',
                player: { kind: 'you' },
                count: { kind: 'multiple', factor: 2, of: { kind: 'coinFlipsMade' } },
              },
            },
          ],
        },
      },
    ],
  }),
  // "Cumulative upkeep—Flip a coin. / Whenever you win a coin flip, this creature deals 1 damage to any target. / Whenever you lose a coin flip, this creature deals 1 damage to any target of an opponent's choice."
  singleFace({
    name: 'SYNTHETIC Coin Minotaur',
    manaCost: ['2', 'R', 'R'],
    types: ['creature'],
    subtypes: ['Minotaur'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 3,
    toughness: 3,
    oracleText:
      "Cumulative upkeep—Flip a coin.\nWhenever you win a coin flip, this creature deals 1 damage to any target.\nWhenever you lose a coin flip, this creature deals 1 damage to any target of an opponent's choice.",
    abilities: [
      { kind: 'keyword', keyword: { kind: 'cumulativeUpkeep', cost: [], flipCoin: true } },
      {
        kind: 'triggered',
        trigger: { kind: 'winsCoinFlip', who: 'you' },
        targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
        effect: {
          kind: 'dealDamage',
          amount: 1,
          to: { kind: 'target', id: 't1' },
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'winsCoinFlip', who: 'you', lost: true },
        targets: [{ id: 't1', chosenBy: 'opponent', what: { kind: 'anyTarget' } }],
        effect: {
          kind: 'dealDamage',
          amount: 1,
          to: { kind: 'target', id: 't1' },
        },
      },
    ],
  }),
  // "{T}: You may cast spells from your hand this turn without paying their mana costs." (the permission of Yusri)
  singleFace({
    name: 'SYNTHETIC Coin Freecaster',
    manaCost: ['2'],
    types: ['artifact'],
    subtypes: [],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{T}: You may cast spells from your hand this turn without paying their mana costs.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: { kind: 'mayCastHandFree', duration: 'untilEndOfTurn' },
      },
    ],
  }),
  // "When this creature enters, choose a number between 1 and 3. Flip that many coins. You gain 1 life for each flip you win. If you won two flips this way, you gain 10 life." (the tally test of Yusri)
  singleFace({
    name: 'SYNTHETIC Coin Threshold',
    manaCost: ['2', 'R'],
    types: ['creature'],
    subtypes: ['Human'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 2,
    oracleText:
      'When this creature enters, choose a number between 1 and 3. Flip that many coins. You gain 1 life for each flip you win. If you won two flips this way, you gain 10 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'chooseNumber', min: 1, max: 3 },
            { kind: 'repeatWhile', effects: [FLIP_A_COIN], limit: { kind: 'chosenNumber' } },
            { kind: 'gainLife', player: { kind: 'you' }, amount: { kind: 'coinFlipsWon' } },
            {
              kind: 'conditional',
              condition: { kind: 'coinFlipsWonAtLeast', count: 2 },
              effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 10 },
            },
          ],
        },
      },
    ],
  }),
  // "Whenever a nontoken creature you control enters, flip a coin until you lose a flip. For each flip you won, create a token that's a copy of that creature. Those tokens gain haste. Exile them at the beginning of the next end step." (Mirror March)
  singleFace({
    name: 'SYNTHETIC Coin Mirror',
    manaCost: ['3', 'R'],
    types: ['enchantment'],
    subtypes: [],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      "Whenever a nontoken creature you control enters, flip a coin until you lose a flip. For each flip you won, create a token that's a copy of that creature. Those tokens gain haste. Exile them at the beginning of the next end step.",
    abilities: [
      {
        kind: 'triggered',
        trigger: {
          kind: 'entersBattlefield',
          what: { types: ['creature'], token: false, controller: 'you' },
        },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'repeatWhile', effects: [FLIP_A_COIN], condition: { kind: 'coinFlipWon' } },
            {
              kind: 'createToken',
              token: { kind: 'copyOf', object: { kind: 'triggerSubject' } },
              count: { kind: 'coinFlipsWon' },
            },
            {
              kind: 'grantKeyword',
              objects: { kind: 'moved' },
              keyword: { kind: 'haste' },
              duration: 'permanent',
            },
            {
              kind: 'delayedTrigger',
              at: { step: 'endStep', whose: 'each' },
              effect: { kind: 'exile', objects: { kind: 'moved' } },
            },
          ],
        },
      },
    ],
  }),
  // "Flip a coin until you lose a flip or choose to stop flipping. If you lose a flip, ~ has no effect. If you win one or more flips, you gain 1 life. If you win two or more flips, you gain 10 life. If you win three or more flips, you gain 100 life." (the shape of Fiery Gambit)
  singleFace({
    name: 'SYNTHETIC Coin Gambit',
    manaCost: ['R'],
    types: ['sorcery'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Flip a coin until you lose a flip or choose to stop flipping. If you lose a flip, ~ has no effect. If you win one or more flips, you gain 1 life. If you win two or more flips, you gain 10 life. If you win three or more flips, you gain 100 life.',
    spell: {
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'repeatWhile',
            effects: [FLIP_A_COIN],
            condition: { kind: 'coinFlipWon' },
            mayStop: true,
          },
          ...[
            [1, 1],
            [2, 10],
            [3, 100],
          ].map(([count, life]) => ({
            kind: 'conditional' as const,
            condition: { kind: 'coinFlipsWonAtLeast' as const, count: count ?? 0 },
            effect: {
              kind: 'conditional' as const,
              condition: { kind: 'coinFlipWon' as const },
              effect: {
                kind: 'gainLife' as const,
                player: { kind: 'you' as const },
                amount: life ?? 0,
              },
            },
          })),
        ],
      },
    },
  }),
  // "{T}: You choose target creature an opponent controls, and that opponent chooses target creature. Flip a coin. If you win the flip, destroy the creature you chose. If you lose the flip, destroy the creature your opponent chose." (Mogg Assassin)
  singleFace({
    name: 'SYNTHETIC Coin Assassin',
    manaCost: ['2', 'R'],
    types: ['creature'],
    subtypes: ['Goblin', 'Assassin'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 1,
    oracleText:
      '{T}: You choose target creature an opponent controls, and that opponent chooses target creature. Flip a coin. If you win the flip, destroy the creature you chose. If you lose the flip, destroy the creature your opponent chose.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
            },
          },
          {
            id: 't2',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
            chosenByControllerOf: 't1',
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            FLIP_A_COIN,
            {
              kind: 'conditional',
              condition: { kind: 'coinFlipWon' },
              effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
            },
            {
              kind: 'conditional',
              condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
              effect: { kind: 'destroy', objects: { kind: 'target', id: 't2' } },
            },
          ],
        },
      },
    ],
  }),
  // "Whenever a creature attacks, flip a coin. If you win the flip, the next time that creature would deal combat damage this turn, it deals double that damage instead. If you lose the flip, the next
  // time that creature would deal combat damage this turn, prevent that damage." (Impulsive Maneuvers)
  singleFace({
    name: 'SYNTHETIC Coin Maneuvers',
    manaCost: ['2', 'R', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      'Whenever a creature attacks, flip a coin. If you win the flip, the next time that creature would deal combat damage this turn, it deals double that damage instead. If you lose the flip, the next time that creature would deal combat damage this turn, prevent that damage.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { types: ['creature'] } },
        effect: {
          kind: 'sequence',
          effects: [
            FLIP_A_COIN,
            {
              kind: 'conditional',
              condition: { kind: 'coinFlipWon' },
              effect: {
                kind: 'doubleNextCombatDamage',
                by: { kind: 'triggerSubject' },
                duration: 'untilEndOfTurn',
              },
            },
            {
              kind: 'conditional',
              condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
              effect: {
                kind: 'preventDamage',
                scope: 'combat',
                amount: 'all',
                to: { kind: 'any' },
                by: { kind: 'triggerSubject' },
                once: true,
                duration: 'untilEndOfTurn',
              },
            },
          ],
        },
      },
    ],
  }),
  // "At the beginning of each player's upkeep, that player gains control of this enchantment. When you gain control of this enchantment from another player, choose a creature you control and an
  // opponent. Flip a coin. If you lose the flip, that opponent gains control of that creature." (Risky Move)
  singleFace({
    name: 'SYNTHETIC Coin Risky Move',
    manaCost: ['3', 'R'],
    types: ['enchantment'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText:
      "At the beginning of each player's upkeep, that player gains control of this enchantment. When you gain control of this enchantment from another player, choose a creature you control and an opponent. Flip a coin. If you lose the flip, that opponent gains control of that creature.",
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'upkeep', whose: 'each' },
        effect: {
          kind: 'gainControl',
          objects: { kind: 'this' },
          player: { kind: 'triggerPlayer' },
          duration: 'permanent',
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'gainsControlOfThis' },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'chooseObjects',
              id: 'creature',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
              count: 1,
              exactly: true,
            },
            { kind: 'choosePlayer', among: 'opponent' },
            FLIP_A_COIN,
            {
              kind: 'conditional',
              condition: { kind: 'not', term: { kind: 'coinFlipWon' } },
              effect: {
                kind: 'gainControl',
                objects: { kind: 'chosen', id: 'creature' },
                player: { kind: 'chosenPlayer' },
                duration: 'permanent',
              },
            },
          ],
        },
      },
    ],
  }),
];
