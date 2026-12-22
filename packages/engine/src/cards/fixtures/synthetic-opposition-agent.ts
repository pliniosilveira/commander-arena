/**
 * SYNTHETIC CARDS FOR CONTROL OF A SEARCHING OPPONENT AND THE CARDS THEY FIND. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of "You control your opponents while they're searching their libraries" and "While an opponent is searching their library, they exile each card they
 * find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them." (CR 723.2, 701.23, 609.4b): an
 * Agent-like creature with both abilities, one with each half alone, and the searches it meets (an instant tutor, a land fetch, a group search, "its controller may search").
 * Names start with "SYNTHETIC "; oracleId is null. The text describes what the AST does; it is not Oracle text, and none of these is the definition of a real card.
 */
import type { Effect } from '../../ast/types';
import type { CardDefinition } from '../definition';
import { singleFace } from './helpers';

type SearchEffect = Extract<Effect, { kind: 'search' }>;

const search = (extra: Partial<SearchEffect> = {}): Effect => ({
  kind: 'search',
  player: { kind: 'you' },
  filter: {},
  max: 1,
  destinations: [{ zone: 'hand', count: 1 }],
  reveal: false,
  shuffle: true,
  ...extra,
});

const instant = (name: string, oracleText: string, effect: Effect) =>
  singleFace({
    name,
    manaCost: ['1'],
    types: ['instant'],
    colors: [],
    colorIdentity: [],
    oracleText,
    spell: { effect },
  });

const creature = (
  name: string,
  oracleText: string,
  abilities: CardDefinition['faces'][0]['abilities'],
) =>
  singleFace({
    name,
    manaCost: ['2', 'B'],
    types: ['creature'],
    colors: ['B'],
    colorIdentity: ['B'],
    power: 3,
    toughness: 2,
    oracleText,
    abilities,
  });

const CONTROL = "You control your opponents while they're searching their libraries.";
const EXILE =
  'While an opponent is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.';

export const SYNTHETIC_OPPOSITION_AGENT_LIST: readonly CardDefinition[] = [
  creature('SYNTHETIC Opposition Agent', `${CONTROL}\n${EXILE}`, [
    { kind: 'static', static: { kind: 'controlOpponentsSearching' } },
    { kind: 'static', static: { kind: 'opponentSearchExiles' } },
  ]),
  creature('SYNTHETIC Control Agent', CONTROL, [
    { kind: 'static', static: { kind: 'controlOpponentsSearching' } },
  ]),
  creature('SYNTHETIC Exile Agent', EXILE, [
    { kind: 'static', static: { kind: 'opponentSearchExiles' } },
  ]),
  instant(
    'SYNTHETIC Instant Tutor',
    'Search your library for a card, put it into your hand, then shuffle.',
    search(),
  ),
  instant(
    'SYNTHETIC Instant Creature Tutor',
    'Search your library for a creature card, put it into your hand, then shuffle.',
    search({ filter: { types: ['creature'] } }),
  ),
  instant(
    'SYNTHETIC Group Tutor',
    'Each player searches their library for a card, puts it into their hand, then shuffles.',
    search({ player: { kind: 'eachPlayer' } }),
  ),
  singleFace({
    name: 'SYNTHETIC Test Fetch',
    manaCost: null,
    types: ['land'],
    colors: [],
    colorIdentity: [],
    oracleText:
      '{T}, Sacrifice this land: Search your library for a Forest or Island card, put it onto the battlefield, then shuffle.',
    abilities: [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }, { kind: 'sacrifice', what: { kind: 'this' } }],
        effect: search({
          filter: { anyOf: [{ subtypes: ['Forest'] }, { subtypes: ['Island'] }] },
          destinations: [{ zone: 'battlefield', count: 1 }],
        }),
      },
    ],
  }),
];
