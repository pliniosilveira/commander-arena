/**
 * The three dungeon cards of Adventures in the Forgotten Realms (CR 309): data only, as `dungeon-data.ts` holds Undercity. "Venture into the dungeon" chooses among them (CR 701.49a).
 * The names, rooms, room effects and arrows are the real ones, as Scryfall gives them (read with the repository's Scryfall lookup workflow); each room effect is an ordinary
 * effect of the AST, run as the room ability resolves (CR 309.4c: "When you move your venture marker into this room, [effect]"), "you" being the dungeon's owner.
 *
 * - Lost Mine of Phandelver: Cave Entrance leads to Goblin Lair and Mine Tunnels; Goblin Lair to Storeroom and Dark Pool; Mine Tunnels to Dark Pool and Fungi Cavern; Storeroom, Dark
 *   Pool and Fungi Cavern to Temple of Dumathoin, the bottommost room.
 * - Dungeon of the Mad Mage: Yawning Portal leads to Dungeon Level; Dungeon Level to Goblin Bazaar and Twisted Caverns; both to Lost Level; Lost Level to Runestone Caverns and
 *   Muiral's Graveyard; both to Deep Mines; Deep Mines to Mad Wizard's Lair, the bottommost room.
 * - Tomb of Annihilation: Trapped Entry leads to Veils of Fear and Oubliette; Veils of Fear to Sandfall Cell; Sandfall Cell and Oubliette to Cradle of the Death God, the bottommost room.
 */
import type {
  Effect,
  LostMineRoom,
  MadMageRoom,
  ObjectSelector,
  TargetSpec,
  TokenDefinition,
  TombRoom,
} from '../ast/types';
import type { DungeonData } from './dungeon-shape';

const YOU = { kind: 'you' } as const;
const T1: ObjectSelector = { kind: 'target', id: 't1' };
const CREATURE_TARGET: TargetSpec = {
  id: 't1',
  what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
};
const TREASURE: Effect = {
  kind: 'createToken',
  token: { kind: 'preset', preset: 'Treasure' },
  count: 1,
};

/** A creature token with no abilities. */
function creatureToken(
  name: string,
  subtypes: readonly string[],
  color: 'R' | 'B',
  power: number,
  toughness: number,
): TokenDefinition {
  return {
    name,
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes,
    colors: [color],
    power,
    toughness,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [],
  };
}

/** "The Atropal, a legendary 4/4 black God Horror creature token with deathtouch" (Cradle of the Death God). */
const THE_ATROPAL: TokenDefinition = {
  name: 'The Atropal',
  manaCost: null,
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['God', 'Horror'],
  colors: ['B'],
  power: 4,
  toughness: 4,
  loyalty: null,
  defense: null,
  oracleText: 'Deathtouch',
  abilities: [{ kind: 'keyword', keyword: { kind: 'deathtouch' } }],
};

/**
 * "Each player loses 2 life unless they [do something]" (CR 118.12a, 101.4): each player, in APNAP order, may do it; each who does not (or cannot: no card in hand, no permanent to
 * sacrifice) loses 2 life. All answer before anything happens (`playersMay`).
 */
function loseTwoUnless(effect: Effect): Effect {
  return {
    kind: 'playersMay',
    players: { kind: 'eachPlayer' },
    runsAs: 'chooser',
    effect,
    otherwise: { kind: 'loseLife', player: { kind: 'declinedPlayer' }, amount: 2 },
  };
}

/** A sacrifice of one permanent of the kinds the filter names, chosen by the player who sacrifices. */
function sacrificeOne(types: readonly ('creature' | 'artifact' | 'land')[]): Effect {
  return {
    kind: 'sacrifice',
    objects: {
      kind: 'choose',
      filter:
        types.length === 1 ? { types: [...types] } : { anyOf: types.map((t) => ({ types: [t] })) },
    },
  };
}

export const LOST_MINE_OF_PHANDELVER: DungeonData<LostMineRoom> = {
  name: 'Lost Mine of Phandelver',
  top: 'caveEntrance',
  rooms: {
    caveEntrance: {
      name: 'Cave Entrance',
      text: 'Scry 1.',
      exits: ['goblinLair', 'mineTunnels'],
      effect: { kind: 'scry', count: 1 },
    },
    goblinLair: {
      name: 'Goblin Lair',
      text: 'Create a 1/1 red Goblin creature token.',
      exits: ['storeroom', 'darkPool'],
      effect: {
        kind: 'createToken',
        token: { kind: 'custom', definition: creatureToken('Goblin', ['Goblin'], 'R', 1, 1) },
        count: 1,
      },
    },
    mineTunnels: {
      name: 'Mine Tunnels',
      text: 'Create a Treasure token.',
      exits: ['darkPool', 'fungiCavern'],
      effect: TREASURE,
    },
    storeroom: {
      name: 'Storeroom',
      text: 'Put a +1/+1 counter on target creature.',
      exits: ['templeOfDumathoin'],
      targets: [CREATURE_TARGET],
      effect: { kind: 'addCounters', objects: T1, counter: '+1/+1', count: 1 },
    },
    darkPool: {
      name: 'Dark Pool',
      text: 'Each opponent loses 1 life and you gain 1 life.',
      exits: ['templeOfDumathoin'],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: 1 },
          { kind: 'gainLife', player: YOU, amount: 1 },
        ],
      },
    },
    fungiCavern: {
      name: 'Fungi Cavern',
      text: 'Target creature gets -4/-0 until your next turn.',
      exits: ['templeOfDumathoin'],
      targets: [CREATURE_TARGET],
      effect: {
        kind: 'modifyPt',
        objects: T1,
        power: -4,
        toughness: 0,
        duration: 'untilYourNextTurn',
      },
    },
    templeOfDumathoin: {
      name: 'Temple of Dumathoin',
      text: 'Draw a card.',
      exits: [],
      effect: { kind: 'draw', player: YOU, count: 1 },
    },
  },
};

export const DUNGEON_OF_THE_MAD_MAGE: DungeonData<MadMageRoom> = {
  name: 'Dungeon of the Mad Mage',
  top: 'yawningPortal',
  rooms: {
    yawningPortal: {
      name: 'Yawning Portal',
      text: 'You gain 1 life.',
      exits: ['dungeonLevel'],
      effect: { kind: 'gainLife', player: YOU, amount: 1 },
    },
    dungeonLevel: {
      name: 'Dungeon Level',
      text: 'Scry 1.',
      exits: ['goblinBazaar', 'twistedCaverns'],
      effect: { kind: 'scry', count: 1 },
    },
    goblinBazaar: {
      name: 'Goblin Bazaar',
      text: 'Create a Treasure token.',
      exits: ['lostLevel'],
      effect: TREASURE,
    },
    twistedCaverns: {
      name: 'Twisted Caverns',
      text: "Target creature can't attack until your next turn.",
      exits: ['lostLevel'],
      targets: [CREATURE_TARGET],
      effect: {
        kind: 'restrict',
        objects: T1,
        restriction: 'cantAttack',
        duration: 'untilYourNextTurn',
      },
    },
    lostLevel: {
      name: 'Lost Level',
      text: 'Scry 2.',
      exits: ['runestoneCaverns', 'muiralsGraveyard'],
      effect: { kind: 'scry', count: 2 },
    },
    runestoneCaverns: {
      name: 'Runestone Caverns',
      text: 'Exile the top two cards of your library. You may play them.',
      exits: ['deepMines'],
      // CR 611.2a: the permission states no duration, so it lasts as long as the cards stay in exile (a card that leaves exile is a new object, CR 400.7).
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exileTop', count: 2 },
          { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'whileExiled' },
        ],
      },
    },
    muiralsGraveyard: {
      name: "Muiral's Graveyard",
      text: 'Create two 1/1 black Skeleton creature tokens.',
      exits: ['deepMines'],
      effect: {
        kind: 'createToken',
        token: { kind: 'custom', definition: creatureToken('Skeleton', ['Skeleton'], 'B', 1, 1) },
        count: 2,
      },
    },
    deepMines: {
      name: 'Deep Mines',
      text: 'Scry 3.',
      exits: ['madWizardsLair'],
      effect: { kind: 'scry', count: 3 },
    },
    madWizardsLair: {
      name: "Mad Wizard's Lair",
      text: 'Draw three cards and reveal them. You may cast one of them without paying its mana cost.',
      exits: [],
      // CR 701.20a, 608.2g, 118.9: the three cards drawn are revealed and are what `moved` names; one of them may be cast from the hand as this resolves.
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'draw', player: YOU, count: 3, reveal: true },
          { kind: 'castFree', objects: { kind: 'moved' }, fromHand: true },
        ],
      },
    },
  },
};

export const TOMB_OF_ANNIHILATION: DungeonData<TombRoom> = {
  name: 'Tomb of Annihilation',
  top: 'trappedEntry',
  rooms: {
    trappedEntry: {
      name: 'Trapped Entry',
      text: 'Each player loses 1 life.',
      exits: ['veilsOfFear', 'oubliette'],
      effect: { kind: 'loseLife', player: { kind: 'eachPlayer' }, amount: 1 },
    },
    veilsOfFear: {
      name: 'Veils of Fear',
      text: 'Each player loses 2 life unless they discard a card.',
      exits: ['sandfallCell'],
      effect: loseTwoUnless({ kind: 'discard', player: YOU, count: 1 }),
    },
    sandfallCell: {
      name: 'Sandfall Cell',
      text: 'Each player loses 2 life unless they sacrifice a creature, artifact, or land of their choice.',
      exits: ['cradleOfTheDeathGod'],
      effect: loseTwoUnless(sacrificeOne(['creature', 'artifact', 'land'])),
    },
    oubliette: {
      name: 'Oubliette',
      text: 'Discard a card and sacrifice a creature, an artifact, and a land.',
      exits: ['cradleOfTheDeathGod'],
      // CR 701.9, 701.21a: the three sacrifices are made one after the other (`docs/ROADMAP.md`); a permanent sacrificed for one kind is gone for the next.
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'discard', player: YOU, count: 1 },
          sacrificeOne(['creature']),
          sacrificeOne(['artifact']),
          sacrificeOne(['land']),
        ],
      },
    },
    cradleOfTheDeathGod: {
      name: 'Cradle of the Death God',
      text: 'Create The Atropal, a legendary 4/4 black God Horror creature token with deathtouch.',
      exits: [],
      effect: { kind: 'createToken', token: { kind: 'custom', definition: THE_ATROPAL }, count: 1 },
    },
  },
};
