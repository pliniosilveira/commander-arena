// SYNTHETIC cards of the blunder suite: invented shapes, not real Magic cards. Each one is written out
// by hand (text and AST) so a position can hold an activated ability the agent must judge.
import type { Ability, CardDefinition, Cost, Effect } from '@commander-arena/engine';

const YOU = { kind: 'you' } as const;

function permanent(
  name: string,
  types: readonly ('artifact' | 'creature')[],
  oracleText: string,
  abilities: readonly Ability[],
  pt: { power: number; toughness: number } | null = null,
): CardDefinition {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost: ['2'],
        supertypes: [],
        types,
        subtypes: types.includes('creature') ? ['Construct'] : [],
        colors: [],
        power: pt?.power ?? null,
        toughness: pt?.toughness ?? null,
        loyalty: null,
        defense: null,
        oracleText,
        abilities,
        spell: null,
      },
    ],
    colorIdentity: [],
    support: 'supported',
  };
}

const activated = (cost: readonly Cost[], effect: Effect, extra: Partial<Ability> = {}): Ability =>
  ({ kind: 'activated', cost, effect, ...extra }) as Ability;

/** SYNTHETIC: "{3}: Draw a card." A mana sink for spare mana. */
export const LIBRARY_LAMP = permanent('SYNTHETIC Library Lamp', ['artifact'], '{3}: Draw a card.', [
  activated([{ kind: 'mana', symbols: ['3'] }], { kind: 'draw', player: YOU, count: 1 }),
]);

/** SYNTHETIC: a 1/1 creature with "{T}: This creature deals 1 damage to any target." */
export const PINGER = permanent(
  'SYNTHETIC Pinging Adept',
  ['creature'],
  '{T}: This creature deals 1 damage to any target.',
  [
    activated(
      [{ kind: 'tap' }],
      { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      { targets: [{ id: 't1', what: { kind: 'anyTarget' } }] },
    ),
  ],
  { power: 1, toughness: 1 },
);

/** SYNTHETIC: "{T}: You lose 3 life." An ability that only hurts its controller. */
export const CURSED_IDOL = permanent(
  'SYNTHETIC Cursed Idol',
  ['artifact'],
  '{T}: You lose 3 life.',
  [activated([{ kind: 'tap' }], { kind: 'loseLife', player: YOU, amount: 3 })],
);

/** SYNTHETIC: "{T}, Pay 3 life: Proliferate." (the shape of Staff of Compleation): with no counter anywhere it only costs life. */
export const COUNTER_STAFF = permanent(
  'SYNTHETIC Counter Staff',
  ['artifact'],
  '{T}, Pay 3 life: Proliferate.',
  [activated([{ kind: 'tap' }, { kind: 'payLife', amount: 3 }], { kind: 'proliferate' })],
);

/** SYNTHETIC: "{1}: Scry 1." A cheap filler ability that changes nothing the board shows. */
export const SCRY_ORB = permanent('SYNTHETIC Scrying Orb', ['artifact'], '{1}: Scry 1.', [
  activated([{ kind: 'mana', symbols: ['1'] }], { kind: 'scry', player: YOU, count: 1 }),
]);

/** A SYNTHETIC creature token definition of the given name, types and size. */
const token = (name: string, types: readonly string[], power: number, toughness: number) =>
  ({
    kind: 'custom',
    definition: {
      name,
      manaCost: null,
      supertypes: [],
      types,
      subtypes: [name],
      colors: [],
      power,
      toughness,
      loyalty: null,
      defense: null,
      oracleText: '',
      abilities: [],
    },
  }) as const;

/** SYNTHETIC: a 2/2 creature (a commander in its tests) with "{2}, {T}: Create a 2/2 Soldier creature token." */
export const BANNER_CAPTAIN = permanent(
  'SYNTHETIC Banner Captain',
  ['creature'],
  '{2}, {T}: Create a 2/2 colorless Soldier creature token.',
  [
    activated([{ kind: 'mana', symbols: ['2'] }, { kind: 'tap' }], {
      kind: 'createToken',
      token: token('Soldier', ['creature'], 2, 2),
      count: 1,
    } as Effect),
  ],
  { power: 2, toughness: 2 },
);

/** SYNTHETIC: "{2}: Create a 1/1 colorless Servo artifact creature token. Activate only as a sorcery." A repeatable token maker. */
export const SERVO_WORKS = permanent(
  'SYNTHETIC Servo Works',
  ['artifact'],
  '{2}: Create a 1/1 colorless Servo artifact creature token. Activate only as a sorcery.',
  [
    activated(
      [{ kind: 'mana', symbols: ['2'] }],
      {
        kind: 'createToken',
        token: token('Servo', ['artifact', 'creature'], 1, 1),
        count: 1,
      } as Effect,
      { timing: 'sorcery' },
    ),
  ],
);

/** SYNTHETIC: a 1/3 creature with "Sacrifice another creature: Create two 2/2 colorless Zombie creature tokens." A sacrifice outlet with value (Gisa-like). */
export const GRAVE_CALLER = permanent(
  'SYNTHETIC Grave Caller',
  ['creature'],
  'Sacrifice another creature: Create two 2/2 colorless Zombie creature tokens.',
  [
    activated([{ kind: 'sacrifice', what: { types: ['creature'], other: true } }], {
      kind: 'createToken',
      token: token('Zombie', ['creature'], 2, 2),
      count: 2,
    } as Effect),
  ],
  { power: 1, toughness: 3 },
);

/** SYNTHETIC: "{2}, Sacrifice a creature: You gain 5 life." An outlet that costs mana, so each use counts. */
export const TITHE_ALTAR = permanent(
  'SYNTHETIC Tithe Altar',
  ['artifact'],
  '{2}, Sacrifice a creature: You gain 5 life.',
  [
    activated(
      [
        { kind: 'mana', symbols: ['2'] },
        { kind: 'sacrifice', what: { types: ['creature'] } },
      ],
      { kind: 'gainLife', player: YOU, amount: 5 },
    ),
  ],
);

/** SYNTHETIC: "When this creature dies, draw a card and create a 4/3 colorless Demon creature token." Worth more dead than alive. */
export const WILLING_MARTYR = permanent(
  'SYNTHETIC Willing Martyr',
  ['creature'],
  'When this creature dies, draw a card and create a 4/3 colorless Demon creature token.',
  [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'draw', player: YOU, count: 1 },
          { kind: 'createToken', token: token('Demon', ['creature'], 4, 3), count: 1 },
        ],
      },
    } as Ability,
  ],
  { power: 1, toughness: 1 },
);

/** SYNTHETIC: "Sacrifice a creature: This artifact deals 1 damage to any target." A repeatable burn outlet (Bombardment-like). */
export const BOMBARD_ENGINE = permanent(
  'SYNTHETIC Bombard Engine',
  ['artifact'],
  'Sacrifice a creature: This artifact deals 1 damage to any target.',
  [
    activated(
      [{ kind: 'sacrifice', what: { types: ['creature'] } }],
      { kind: 'dealDamage', amount: 1, to: { kind: 'target', id: 't1' } },
      { targets: [{ id: 't1', what: { kind: 'anyTarget' } }] },
    ),
  ],
);

/**
 * SYNTHETIC: "{T}, Put a page counter on this artifact: Scry 1. {2}, {T}, Put a page counter on this artifact: Draw a
 * card." The shape of the first two abilities of a page-counter tome (Mazemind Tome-like), as the parser reads them.
 */
export const PAGE_TOME = permanent(
  'SYNTHETIC Page Tome',
  ['artifact'],
  '{T}, Put a page counter on this artifact: Scry 1.\n{2}, {T}, Put a page counter on this artifact: Draw a card.',
  [
    activated([{ kind: 'tap' }, { kind: 'putCounters', counter: 'page', count: 1 }], {
      kind: 'scry',
      count: 1,
    }),
    activated(
      [
        { kind: 'mana', symbols: ['2'] },
        { kind: 'tap' },
        { kind: 'putCounters', counter: 'page', count: 1 },
      ],
      { kind: 'draw', player: YOU, count: 1 },
    ),
  ],
);

/** SYNTHETIC: a 1/1 creature with "Sacrifice a creature: Scry 1." A free outlet that only scries (Viscera Seer-like). */
export const SEER_OUTLET = permanent(
  'SYNTHETIC Seer Outlet',
  ['creature'],
  'Sacrifice a creature: Scry 1.',
  [activated([{ kind: 'sacrifice', what: { types: ['creature'] } }], { kind: 'scry', count: 1 })],
  { power: 1, toughness: 1 },
);

/**
 * SYNTHETIC: a land with "{T}, Sacrifice this land: Search your library for a basic land card, put it onto the
 * battlefield tapped, then shuffle." A fetch land (Evolving Wilds-like) that makes no mana itself.
 */
export const FETCH_LAND: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Fetching Wilds',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Fetching Wilds',
      manaCost: null,
      supertypes: [],
      types: ['land'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText:
        '{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.',
      abilities: [
        activated([{ kind: 'tap' }, { kind: 'sacrifice', what: { kind: 'this' } }], {
          kind: 'search',
          player: YOU,
          filter: { types: ['land'], supertypes: ['basic'] },
          max: 1,
          destinations: [{ zone: 'battlefield', tapped: true, count: 1 }],
          reveal: false,
          shuffle: true,
        } as Effect),
      ],
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

/**
 * SYNTHETIC: "{2}, {T}: Reveal the top card of your library. If it's a creature card, create a 1/1 Saproling creature
 * token. If it's a land card, put it onto the battlefield. If it's a noncreature, nonland card, you gain 2 life."
 * (Druidic Satchel-like: every branch gives something.)
 */
export const SEED_SATCHEL = permanent(
  'SYNTHETIC Seed Satchel',
  ['artifact'],
  "{2}, {T}: Reveal the top card of your library. If it's a creature card, create a 1/1 Saproling creature token. If it's a land card, put it onto the battlefield. If it's a noncreature, nonland card, you gain 2 life.",
  [
    activated([{ kind: 'mana', symbols: ['2'] }, { kind: 'tap' }], {
      kind: 'revealTopBranches',
      player: YOU,
      branches: [
        {
          ifMatches: { types: ['creature'] },
          onMatch: {
            kind: 'createToken',
            token: token('Saproling', ['creature'], 1, 1),
            count: 1,
          },
        },
        { ifMatches: { types: ['land'] }, to: 'battlefield' },
        {
          ifMatches: { notTypes: ['creature', 'land'] },
          onMatch: { kind: 'gainLife', player: YOU, amount: 2 },
        },
      ],
    } as Effect),
  ],
);

/**
 * SYNTHETIC: "{1}: Target creature gets +2/+0 until end of turn. Activate only as a sorcery." A pump that can be
 * used only before combat, never after the blockers.
 */
export const WAR_DRUM = permanent(
  'SYNTHETIC War Drum',
  ['artifact'],
  '{1}: Target creature gets +2/+0 until end of turn. Activate only as a sorcery.',
  [
    activated(
      [{ kind: 'mana', symbols: ['1'] }],
      {
        kind: 'modifyPt',
        objects: { kind: 'target', id: 't1' },
        power: 2,
        toughness: 0,
        duration: 'untilEndOfTurn',
      } as Effect,
      {
        targets: [
          {
            id: 't1',
            what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
          },
        ],
        timing: 'sorcery',
      },
    ),
  ],
);

/** SYNTHETIC: a 1/1 creature with "{T}: Draw a card. Activate only as a sorcery." Card advantage that costs a blocker. */
export const STUDY_SAGE = permanent(
  'SYNTHETIC Study Sage',
  ['creature'],
  '{T}: Draw a card. Activate only as a sorcery.',
  [
    activated(
      [{ kind: 'tap' }],
      { kind: 'draw', player: YOU, count: 1 },
      {
        timing: 'sorcery',
      },
    ),
  ],
  { power: 1, toughness: 1 },
);

/** SYNTHETIC: a 3/3 creature with "{T}: Draw a card. Activate only as a sorcery." The card or the attack: not both. */
export const STUDY_BRUTE = permanent(
  'SYNTHETIC Study Brute',
  ['creature'],
  '{T}: Draw a card. Activate only as a sorcery.',
  [
    activated(
      [{ kind: 'tap' }],
      { kind: 'draw', player: YOU, count: 1 },
      {
        timing: 'sorcery',
      },
    ),
  ],
  { power: 3, toughness: 3 },
);

const HASTE_SPURS_BASE = permanent(
  'SYNTHETIC Haste Spurs',
  ['artifact'],
  'Equipped creature has haste. Equip {1}',
  [
    {
      kind: 'static',
      static: { kind: 'grantKeyword', subject: { kind: 'attached' }, keyword: { kind: 'haste' } },
    } as Ability,
    {
      kind: 'keyword',
      keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['1'] }] },
    } as Ability,
  ],
);

/** SYNTHETIC: an Equipment with "Equipped creature has haste. Equip {1}". */
export const HASTE_SPURS: CardDefinition = {
  ...HASTE_SPURS_BASE,
  faces: HASTE_SPURS_BASE.faces.map((f) => ({ ...f, subtypes: ['Equipment'] })),
};

/** A 0/13 whose tap swaps its controller's life total with its toughness (the shape of an exchange of life, CR 701.12g). */
export const LIFE_TREE = permanent(
  'SYNTHETIC Life Tree',
  ['creature'],
  "{T}: Exchange your life total with this creature's toughness.",
  [
    activated([{ kind: 'tap' }], {
      kind: 'exchangeLifeWithPt',
      player: YOU,
      object: { kind: 'this' },
      stat: 'toughness',
    }),
  ],
  { power: 0, toughness: 13 },
);

/** An artifact that makes each creature its controller controls assign combat damage by toughness (CR 510.1a). */
export const TOUGH_HIDE = permanent(
  'SYNTHETIC Tough Hide',
  ['artifact'],
  'Each creature you control assigns combat damage equal to its toughness rather than its power.',
  [
    {
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
        restriction: 'assignsDamageByToughness',
      },
    },
  ],
);

/**
 * SYNTHETIC: "{2}: Put a +1/+1 counter on target creature you control. Activate only as a sorcery." A lasting pump
 * that is lost with the creature it went on.
 */
export const GROWTH_ALTAR = permanent(
  'SYNTHETIC Growth Altar',
  ['artifact'],
  '{2}: Put a +1/+1 counter on target creature you control. Activate only as a sorcery.',
  [
    activated(
      [{ kind: 'mana', symbols: ['2'] }],
      {
        kind: 'addCounters',
        objects: { kind: 'target', id: 't1' },
        counter: '+1/+1',
        count: 1,
      } as Effect,
      {
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
            },
          },
        ],
        timing: 'sorcery',
      },
    ),
  ],
);

/** SYNTHETIC: an artifact with "Sacrifice this artifact: Add one mana of any color." (a Gold token's mana ability, CR 111.10c, with no {T}). */
export const GOLD_INGOT = permanent(
  'SYNTHETIC Gold Ingot',
  ['artifact'],
  'Sacrifice this artifact: Add one mana of any color.',
  [
    {
      kind: 'mana',
      cost: [{ kind: 'sacrifice', what: { kind: 'this' } }],
      production: { kind: 'anyColor' },
    },
  ],
);

const T1 = { kind: 'target', id: 't1' } as const;

/** SYNTHETIC: a 6/6 with "Whenever this creature attacks, tap target creature." (the shape of Octopus Umbra's trigger): its attack removes a blocker. */
export const TAPPER_BRUTE = permanent(
  'SYNTHETIC Tapper Brute',
  ['creature'],
  'Whenever this creature attacks, tap target creature.',
  [
    {
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: { kind: 'tap', objects: T1 },
    },
  ],
  { power: 6, toughness: 6 },
);

/** SYNTHETIC: a 1/3 creature that may exile another target creature as it enters, until it leaves (Fiend Hunter-like, issue 1073). */
export const JAILER = permanent(
  'SYNTHETIC Jailer',
  ['creature'],
  "When this creature enters, you may exile another target creature.\nWhen this creature leaves the battlefield, return the exiled card to the battlefield under its owner's control.",
  [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: { zone: 'battlefield', types: ['creature'], other: true },
          },
        },
      ],
      effect: { kind: 'exile', objects: T1, linked: true },
      optional: true,
    },
    {
      kind: 'triggered',
      trigger: { kind: 'leavesBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'moveToZone',
        objects: { kind: 'linkedExile' },
        to: 'battlefield',
        controller: 'owner',
      },
    },
  ],
  { power: 1, toughness: 3 },
);

/** SYNTHETIC: a 2/2 creature with "When this creature enters, you may have target player lose 3 life. If you do, put three +1/+1 counters on it." */
export const DRAINER = permanent(
  'SYNTHETIC Drainer',
  ['creature'],
  'When this creature enters, you may have target player lose 3 life. If you do, put three +1/+1 counters on this creature.',
  [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'may', effect: { kind: 'loseLife', player: T1, amount: 3 } },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: {
              kind: 'addCounters',
              objects: { kind: 'this' },
              counter: '+1/+1',
              count: 3,
            },
          },
        ],
      },
    },
  ],
  { power: 2, toughness: 2 },
);
