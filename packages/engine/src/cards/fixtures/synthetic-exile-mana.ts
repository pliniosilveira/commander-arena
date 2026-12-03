/**
 * SYNTHETIC CARDS FOR A MANA ABILITY THAT EXILES CARDS FROM YOUR GRAVEYARD AND FOR MANA THAT COPIES WHAT IT IS SPENT ON. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of the Sunken Palace work (Tricky Terrain deck, issue 117): "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}. When you spend this mana
 * to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy." (a mana ability whose cost is an `exileFromGraveyard`, and a
 * `spentRider` with `orAbility`), a smaller and a filtered variant of the cost, and a few abilities and spells to spend the mana on. Names start with "SYNTHETIC "; oracleId is
 * null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

export const SYNTHETIC_EXILE_MANA_LIST: readonly CardDefinition[] = [
  // "{T}: Add {U}. {1}{U}, {T}, Exile seven cards from your graveyard: Add {U}. When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy."
  singleFace({
    name: 'SYNTHETIC Sunken Cavern',
    manaCost: null,
    types: ['land'],
    subtypes: ['Cave'],
    colors: [],
    colorIdentity: ['U'],
    oracleText:
      '{T}: Add {U}. {1}{U}, {T}, Exile seven cards from your graveyard: Add {U}. When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy.',
    abilities: [
      { kind: 'mana', cost: [{ kind: 'tap' }], production: { kind: 'fixed', mana: ['U'] } },
      {
        kind: 'mana',
        cost: [
          { kind: 'mana', symbols: ['1', 'U'] },
          { kind: 'tap' },
          { kind: 'exileFromGraveyard', filter: {}, count: 7 },
        ],
        production: { kind: 'fixed', mana: ['U'] },
        spentRider: { spells: {}, orAbility: true, grants: { copySpell: 'may' } },
      },
    ],
  }),
  // "{T}: Add {U}. When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy." (the rider with no cost to pay)
  singleFace({
    name: 'SYNTHETIC Echo Stone',
    manaCost: ['2'],
    types: ['artifact'],
    colors: [],
    colorIdentity: ['U'],
    oracleText:
      '{T}: Add {U}. When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy.',
    abilities: [
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'fixed', mana: ['U'] },
        spentRider: { spells: {}, orAbility: true, grants: { copySpell: 'may' } },
      },
    ],
  }),
  // "{T}, Exile two cards from your graveyard: Add {U}." (a smaller cost, and no mana cost, so a graveyard of a few cards is enough)
  singleFace({
    name: 'SYNTHETIC Ossuary Spring',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: ['U'],
    oracleText: '{T}, Exile two cards from your graveyard: Add {U}.',
    abilities: [
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'exileFromGraveyard', filter: {}, count: 2 }],
        production: { kind: 'fixed', mana: ['U'] },
      },
    ],
  }),
  // "{T}, Exile a creature card from your graveyard: Add {B}." (a kind of card)
  singleFace({
    name: 'SYNTHETIC Bone Spring',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: ['B'],
    oracleText: '{T}, Exile a creature card from your graveyard: Add {B}.',
    abilities: [
      {
        kind: 'mana',
        cost: [
          { kind: 'tap' },
          { kind: 'exileFromGraveyard', filter: { types: ['creature'] }, count: 1 },
        ],
        production: { kind: 'fixed', mana: ['B'] },
      },
    ],
  }),
  // "{1}, {T}: SYNTHETIC Ping Rod deals 1 damage to any target." (an activated ability with a target, to spend the mana on)
  singleFace({
    name: 'SYNTHETIC Ping Rod',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: '{1}, {T}: SYNTHETIC Ping Rod deals 1 damage to any target.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
        targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
        effect: { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      },
    ],
  }),
  // "{1}, {T}: Add {R}{R}." (a mana ability that costs mana: mana spent on it is not spent on a spell or an ability that uses the stack)
  singleFace({
    name: 'SYNTHETIC Mana Doubler',
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: ['R'],
    oracleText: '{1}, {T}: Add {R}{R}.',
    abilities: [
      {
        kind: 'mana',
        cost: [{ kind: 'mana', symbols: ['1'] }, { kind: 'tap' }],
        production: { kind: 'fixed', mana: ['R', 'R'] },
      },
    ],
  }),
  // "Draw a card." (a spell with no target: the copy asks nothing)
  singleFace({
    name: 'SYNTHETIC Brief Insight',
    manaCost: ['1', 'U'],
    types: ['sorcery'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Draw a card.',
    spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
  }),
];
