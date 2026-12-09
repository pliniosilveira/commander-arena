/**
 * SYNTHETIC CARDS FOR THE "TRIGGERS" GROUP OF THE AVENGERS ASSEMBLE DECK (issue 82). NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of what the real cards of the group need from the engine, written out by hand (the cards package checks that the grammar lowers the real Oracle text to
 * these same nodes): a creature that draws when a creature of an opponent that it dealt damage to this turn dies and pings, and a creature that untaps a creature of its controller the first time each turn it becomes tapped during that player's turn.
 * Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { kw, singleFace } from './helpers';

export const SYNTHETIC_AVENGERS_TRIGGERS_LIST: readonly CardDefinition[] = [
  // "Reach
  //  Whenever a creature an opponent controls dies, if ~ dealt damage to it this turn, draw a card.
  //  {T}: ~ deals 1 damage to any target."
  singleFace({
    name: 'SYNTHETIC Reaching Archer',
    manaCost: ['2', 'U', 'R'],
    supertypes: ['legendary'],
    types: ['creature'],
    subtypes: ['Human', 'Archer'],
    colors: ['U', 'R'],
    colorIdentity: ['U', 'R'],
    power: 3,
    toughness: 4,
    oracleText:
      'Reach\nWhenever a creature an opponent controls dies, if ~ dealt damage to it this turn, draw a card.\n{T}: ~ deals 1 damage to any target.',
    abilities: [
      kw('reach'),
      {
        kind: 'triggered',
        trigger: {
          kind: 'dies',
          what: { types: ['creature'], controller: 'opponent', dealtDamageBySourceThisTurn: true },
        },
        effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
  // "Whenever you attack with exactly two creatures, those creatures gain first strike until end of turn, then draw a card. Whenever either of those creatures deals combat damage to
  //  a player this combat, put a +1/+1 counter on it."
  singleFace({
    name: 'SYNTHETIC Pair Rally',
    manaCost: ['1', 'U', 'R'],
    types: ['enchantment'],
    colors: ['U', 'R'],
    colorIdentity: ['U', 'R'],
    oracleText:
      'Whenever you attack with exactly two creatures, those creatures gain first strike until end of turn, then draw a card. Whenever either of those creatures deals combat damage to a player this combat, put a +1/+1 counter on it.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attackBatch', who: 'you', atLeast: 2, exactly: true },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'grantKeyword',
              objects: { kind: 'triggerAttackers' },
              keyword: { kind: 'firstStrike' },
              duration: 'untilEndOfTurn',
            },
            { kind: 'draw', player: { kind: 'you' }, count: 1 },
            {
              kind: 'delayedCombatDamage',
              objects: { kind: 'triggerAttackers' },
              effect: {
                kind: 'addCounters',
                objects: { kind: 'triggerSubject' },
                counter: '+1/+1',
                count: 1,
              },
            },
          ],
        },
      },
    ],
  }),
  // "Flying
  //  Whenever your commander deals combat damage to a player, put a +1/+1 counter on ~.
  //  Whenever you attack with your commander, if this card is in your graveyard, you may return it to the battlefield tapped and attacking."
  singleFace({
    name: 'SYNTHETIC Returning Automaton',
    manaCost: ['3'],
    supertypes: ['legendary'],
    types: ['artifact', 'creature'],
    subtypes: ['Robot', 'Hero'],
    colors: [],
    colorIdentity: [],
    power: 2,
    toughness: 2,
    oracleText:
      'Flying\nWhenever your commander deals combat damage to a player, put a +1/+1 counter on ~.\nWhenever you attack with your commander, if this card is in your graveyard, you may return it to the battlefield tapped and attacking.',
    abilities: [
      kw('flying'),
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', what: { commander: 'yours' }, to: 'player' },
        effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'attackBatch', who: 'you', atLeast: 1, what: { commander: 'yours' } },
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'moveToZone',
              objects: { kind: 'this' },
              to: 'battlefield',
              controller: 'owner',
              tapped: true,
            },
            { kind: 'enterAttacking', objects: { kind: 'moved' } },
          ],
        },
        optional: true,
        interveningIf: { kind: 'thisInYourGraveyard' },
        functionsIn: 'graveyard',
      },
    ],
  }),
  // "Flying
  //  Whenever ~ deals combat damage to a player, look at the top two cards of your library, then exile them face down. Then you may cast a Hero or noncreature spell from among cards
  //  exiled with ~ without paying its mana cost."
  singleFace({
    name: 'SYNTHETIC Chaos Witch',
    manaCost: ['2', 'U', 'R'],
    supertypes: ['legendary'],
    types: ['creature'],
    subtypes: ['Mutant', 'Warlock', 'Hero'],
    colors: ['U', 'R'],
    colorIdentity: ['U', 'R'],
    power: 3,
    toughness: 3,
    oracleText:
      'Flying\nWhenever ~ deals combat damage to a player, look at the top two cards of your library, then exile them face down. Then you may cast a Hero or noncreature spell from among cards exiled with ~ without paying its mana cost.',
    abilities: [
      kw('flying'),
      {
        kind: 'triggered',
        trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exileTop', count: 2, faceDown: true, linked: true, lookAt: true },
            {
              kind: 'castFree',
              objects: { kind: 'linkedExile' },
              filter: { anyOf: [{ subtypes: ['Hero'] }, { notTypes: ['creature'] }] },
            },
          ],
        },
      },
    ],
  }),
  // "Vigilance
  //  Whenever a creature you control becomes tapped during your turn, if it's the first time that creature has become tapped this turn, untap it."
  singleFace({
    name: 'SYNTHETIC Untapping Captain',
    manaCost: ['1', 'W', 'U'],
    supertypes: ['legendary'],
    types: ['creature'],
    subtypes: ['Human', 'Soldier'],
    colors: ['W', 'U'],
    colorIdentity: ['W', 'U'],
    power: 3,
    toughness: 4,
    oracleText:
      "Vigilance\nWhenever a creature you control becomes tapped during your turn, if it's the first time that creature has become tapped this turn, untap it.",
    abilities: [
      kw('vigilance'),
      {
        kind: 'triggered',
        trigger: {
          kind: 'becomesTapped',
          what: { types: ['creature'], controller: 'you' },
          duringTurn: 'you',
          firstTimeEachTurn: true,
        },
        effect: { kind: 'untap', objects: { kind: 'triggerSubject' } },
      },
    ],
  }),
];
