/**
 * Predefined tokens (CR 111.10). The definitions follow the Comprehensive Rules text read with
 * `pnpm rule 111.10`. A preset is `supported` only when every ability it carries is something the
 * engine can run (`SUPPORTED_FEATURES.tokenPresets`): the mana ability of a Treasure and the
 * activated abilities of Food and Clue are.
 */
import type { Ability, TokenDefinition, TokenPreset } from '../ast/types';

const artifactToken = (
  name: string,
  oracleText: string,
  abilities: readonly Ability[],
): TokenDefinition => ({
  name,
  manaCost: null,
  supertypes: [],
  types: ['artifact'],
  subtypes: [name],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText,
  abilities,
});

/**
 * The Gingerbrute token (issue 81, Ginger, Queen of Sweets; the reminder text of the cards that make it): "It's a {1} 1/1 Food Golem artifact creature with haste, \"{1}: This token can't
 * be blocked this turn except by creatures with haste,\" and \"{2}, {T}, Sacrifice this token: You gain 3 life.\"" It is a Food (CR 111.10b: the Food ability) and a creature with mana
 * value 1, which is its mana cost.
 */
export const GINGERBRUTE_TOKEN: TokenDefinition = {
  name: 'Gingerbrute',
  manaCost: ['1'],
  supertypes: [],
  types: ['artifact', 'creature'],
  subtypes: ['Food', 'Golem'],
  colors: [],
  power: 1,
  toughness: 1,
  loyalty: null,
  defense: null,
  oracleText:
    '{1}: This token can\u2019t be blocked this turn except by creatures with haste.\n{2}, {T}, Sacrifice this token: You gain 3 life.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'haste' } },
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['1'] }],
      effect: {
        kind: 'restrict',
        objects: { kind: 'this' },
        restriction: 'cantBeBlockedExceptByHaste',
        duration: 'untilEndOfTurn',
      },
    },
    {
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['2'] },
        { kind: 'tap' },
        { kind: 'sacrifice', what: { kind: 'this' } },
      ],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
    },
  ],
};

/**
 * The Tarmogoyf token (issue 116, Disa the Restless, Tarmogoyf Nest; the reminder text of Tarmogoyf Nest): "It's a {1}{G} Lhurgoyf creature with \"Tarmogoyf's power is equal to the number
 * of card types among cards in all graveyards and its toughness is equal to that number plus 1.\"" Scryfall's token card (Token Creature — Lhurgoyf, mana cost {1}{G}, green, printed
 * `*`/`1+*`) agrees. Its power and toughness are defined by the ability (CR 208.2a, 604.3).
 */
export const TARMOGOYF_TOKEN: TokenDefinition = {
  name: 'Tarmogoyf',
  manaCost: ['1', 'G'],
  supertypes: [],
  types: ['creature'],
  subtypes: ['Lhurgoyf'],
  colors: ['G'],
  power: '*',
  toughness: '*',
  loyalty: null,
  defense: null,
  oracleText:
    "Tarmogoyf's power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1.",
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'characteristicPt',
        power: { kind: 'cardTypesAmong', filter: { zone: 'graveyard' } },
        toughness: {
          kind: 'sum',
          of: [{ kind: 'cardTypesAmong', filter: { zone: 'graveyard' } }, 1],
        },
      },
    },
  ],
};

/**
 * The Incubator token (CR 111.10i, 701.53b, issue 81): a double-faced token. Its front face is a colorless Incubator artifact with "{2}: Transform this token." Its back face is a 0/0 colorless
 * Phyrexian artifact creature named Phyrexian Token. The counters it was made with stay on it as it transforms (CR 701.27a: the same permanent).
 */
export const INCUBATOR_TOKEN: TokenDefinition = {
  ...artifactToken('Incubator', '{2}: Transform this token.', [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['2'] }],
      effect: { kind: 'transform', objects: { kind: 'this' } },
    },
  ]),
  back: {
    name: 'Phyrexian Token',
    manaCost: null,
    supertypes: [],
    types: ['artifact', 'creature'],
    subtypes: ['Phyrexian'],
    colors: [],
    power: 0,
    toughness: 0,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [],
  },
};

/**
 * CR 111.10u (Lander token): "A Lander token is a colorless Lander artifact token with '{2}, {T}, Sacrifice this token: Search your library for a basic land card, put it onto the
 * battlefield tapped, then shuffle.'"
 */
const LANDER_TOKEN: TokenDefinition = artifactToken(
  'Lander',
  '{2}, {T}, Sacrifice this token: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.',
  [
    {
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['2'] },
        { kind: 'tap' },
        { kind: 'sacrifice', what: { kind: 'this' } },
      ],
      effect: {
        kind: 'search',
        player: { kind: 'you' },
        filter: { types: ['land'], supertypes: ['basic'] },
        max: 1,
        destinations: [{ zone: 'battlefield', tapped: true, count: 1 }],
        reveal: false,
        shuffle: true,
      },
    },
  ],
);

/**
 * The Wicked Role token (CR 111.10, 303.7). Source: Scryfall, token set twoe (fetched by the Scryfall lookup workflow): colorless, "Enchant creature / Enchanted creature gets +1/+1. / When this
 * Aura is put into a graveyard from the battlefield, each opponent loses 1 life." It is created attached to a creature, so it is only made by an effect that names the creature (`createToken.attachTo`).
 */
const WICKED_ROLE_TOKEN: TokenDefinition = {
  name: 'Wicked Role',
  manaCost: null,
  supertypes: [],
  types: ['enchantment'],
  subtypes: ['Aura', 'Role'],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText:
    'Enchant creature\nEnchanted creature gets +1/+1.\nWhen this Aura is put into a graveyard from the battlefield, each opponent loses 1 life.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: { kind: 'modifyPt', subject: { kind: 'attached' }, power: 1, toughness: 1 },
    },
    {
      kind: 'triggered',
      trigger: { kind: 'leavesBattlefield', what: { kind: 'this' }, to: 'graveyard' },
      effect: { kind: 'loseLife', player: { kind: 'eachOpponent' }, amount: 1 },
    },
  ],
};

/**
 * The Virtuous Role token (CR 111.10, 303.7). The text is that of the reminder text of Ellivere of the Wild Court; colorless like the other Roles (Scryfall, token set twoe, fetched by the Scryfall
 * lookup workflow, for the four Roles of that set).
 */
const VIRTUOUS_ROLE_TOKEN: TokenDefinition = {
  name: 'Virtuous Role',
  manaCost: null,
  supertypes: [],
  types: ['enchantment'],
  subtypes: ['Aura', 'Role'],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: 'Enchant creature\nEnchanted creature gets +1/+1 for each enchantment you control.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'attached' },
        power: { kind: 'countOf', filter: { types: ['enchantment'], controller: 'you' } },
        toughness: { kind: 'countOf', filter: { types: ['enchantment'], controller: 'you' } },
      },
    },
  ],
};

/**
 * The Monster Role token (CR 111.10, 303.7). Source: Scryfall, token set twoe (fetched by the Scryfall lookup workflow): colorless, "Enchant creature / Enchanted creature gets +1/+1 and has trample."
 */
const MONSTER_ROLE_TOKEN: TokenDefinition = {
  name: 'Monster Role',
  manaCost: null,
  supertypes: [],
  types: ['enchantment'],
  subtypes: ['Aura', 'Role'],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: 'Enchant creature\nEnchanted creature gets +1/+1 and has trample.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: { kind: 'modifyPt', subject: { kind: 'attached' }, power: 1, toughness: 1 },
    },
    {
      kind: 'static',
      static: { kind: 'grantKeyword', subject: { kind: 'attached' }, keyword: { kind: 'trample' } },
    },
  ],
};

/** The Royal Role token (CR 111.10, 303.7). Source: Scryfall, token set twoe (fetched by the Scryfall lookup workflow): colorless, "Enchanted creature gets +1/+1 and has ward {1}." */
const ROYAL_ROLE_TOKEN: TokenDefinition = {
  name: 'Royal Role',
  manaCost: null,
  supertypes: [],
  types: ['enchantment'],
  subtypes: ['Aura', 'Role'],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText: 'Enchant creature\nEnchanted creature gets +1/+1 and has ward {1}.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: { kind: 'modifyPt', subject: { kind: 'attached' }, power: 1, toughness: 1 },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached' },
        keyword: { kind: 'ward', cost: [{ kind: 'mana', symbols: ['1'] }] },
      },
    },
  ],
};

/** The Sorcerer Role token (CR 111.10, 303.7). Source: Scryfall, token set twoe (fetched by the Scryfall lookup workflow): colorless, "Enchanted creature gets +1/+1 and has \"Whenever this creature attacks, scry 1.\"" */
const SORCERER_ROLE_TOKEN: TokenDefinition = {
  name: 'Sorcerer Role',
  manaCost: null,
  supertypes: [],
  types: ['enchantment'],
  subtypes: ['Aura', 'Role'],
  colors: [],
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  oracleText:
    'Enchant creature\nEnchanted creature gets +1/+1 and has "Whenever this creature attacks, scry 1."',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: { kind: 'modifyPt', subject: { kind: 'attached' }, power: 1, toughness: 1 },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantAbility',
        subject: { kind: 'attached' },
        ability: {
          kind: 'triggered',
          trigger: { kind: 'attacks', what: { kind: 'this' } },
          effect: { kind: 'scry', count: 1 },
        },
      },
    },
  ],
};

export const TOKEN_PRESETS: Readonly<Record<TokenPreset, TokenDefinition>> = {
  // Issue 81: the token of Ginger, Queen of Sweets and the cards like it.
  Gingerbrute: GINGERBRUTE_TOKEN,
  // Issue 116: the token of Disa the Restless and Tarmogoyf Nest.
  Tarmogoyf: TARMOGOYF_TOKEN,
  // CR 111.10i, 701.53b (issue 81): the token of Incubate.
  Incubator: INCUBATOR_TOKEN,
  // CR 111.10, 303.7: the token of Witch's Mark and the cards like it.
  'Wicked Role': WICKED_ROLE_TOKEN,
  'Virtuous Role': VIRTUOUS_ROLE_TOKEN,
  'Monster Role': MONSTER_ROLE_TOKEN,
  'Royal Role': ROYAL_ROLE_TOKEN,
  'Sorcerer Role': SORCERER_ROLE_TOKEN,
  // CR 111.10u (Edge of Eternities: Horizon Explorer, Seedship Impact, Larval Scoutlander).
  Lander: LANDER_TOKEN,
  // CR 111.10t (issue 145, Break Down): "{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery."
  Junk: artifactToken(
    'Junk',
    '{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery.',
    [
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }, { kind: 'sacrifice', what: { kind: 'this' } }],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exileTop', count: 1 },
            { kind: 'mayPlay', objects: { kind: 'moved' }, lasts: 'endOfTurn' },
          ],
        },
        timing: 'sorcery',
      },
    ],
  ),
  // Mutagen (Teenage Mutant Ninja Turtles; the rulings of its cards, not the CR text, which was not checked here): a colorless artifact with the subtype Mutagen and "{1}, {T}, Sacrifice this token: Put a +1/+1 counter on target creature. Activate only as a sorcery."
  Mutagen: artifactToken(
    'Mutagen',
    '{1}, {T}, Sacrifice this token: Put a +1/+1 counter on target creature. Activate only as a sorcery.',
    [
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['1'] },
          { kind: 'tap' },
          { kind: 'sacrifice', what: { kind: 'this' } },
        ],
        targets: [{ id: 'grown', what: { kind: 'object', filter: { types: ['creature'] } } }],
        effect: {
          kind: 'addCounters',
          objects: { kind: 'target', id: 'grown' },
          counter: '+1/+1',
          count: 1,
        },
        timing: 'sorcery',
      },
    ],
  ),
  // CR 111.10 (Wreck Hunter; the letter of the Powerstone subrule is unverified: the CR text is absent here): "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell."
  Powerstone: artifactToken(
    'Powerstone',
    '{T}: Add {C}. This mana can’t be spent to cast a nonartifact spell.',
    [
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'fixed', mana: ['C'] },
        spendOnly: { noSpellsWithout: ['artifact'] },
      },
    ],
  ),
  // Wakanda Forever (the reminder text of Dora Milaje Elite): "an artifact with indestructible and '{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.'" The CR text was absent when this was written.
  Vibranium: artifactToken(
    'Vibranium',
    '{T}: Add {C}. This mana can\u2019t be spent to cast a nonartifact spell.',
    [
      { kind: 'keyword', keyword: { kind: 'indestructible' } },
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'fixed', mana: ['C'] },
        spendOnly: { noSpellsWithout: ['artifact'] },
      },
    ],
  ),
  // CR 111.10a: "{T}, Sacrifice this token: Add one mana of any color."
  Treasure: artifactToken('Treasure', '{T}, Sacrifice this token: Add one mana of any color.', [
    {
      kind: 'mana',
      cost: [{ kind: 'tap' }, { kind: 'sacrifice', what: { kind: 'this' } }],
      production: { kind: 'anyColor' },
    },
  ]),
  // CR 111.10b: "{2}, {T}, Sacrifice this token: You gain 3 life."
  Food: artifactToken('Food', '{2}, {T}, Sacrifice this token: You gain 3 life.', [
    {
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['2'] },
        { kind: 'tap' },
        { kind: 'sacrifice', what: { kind: 'this' } },
      ],
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
    },
  ]),
  // CR 111.10g: "{1}, {T}, Discard a card, Sacrifice this token: Draw a card."
  Blood: artifactToken('Blood', '{1}, {T}, Discard a card, Sacrifice this token: Draw a card.', [
    {
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['1'] },
        { kind: 'tap' },
        { kind: 'discard', count: 1 },
        { kind: 'sacrifice', what: { kind: 'this' } },
      ],
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ]),
  // CR 111.10c: "Sacrifice this token: Add one mana of any color."
  Gold: artifactToken('Gold', 'Sacrifice this token: Add one mana of any color.', [
    {
      kind: 'mana',
      cost: [{ kind: 'sacrifice', what: { kind: 'this' } }],
      production: { kind: 'anyColor' },
    },
  ]),
  // CR 111.10f: "{2}, Sacrifice this token: Draw a card."
  Clue: artifactToken('Clue', '{2}, Sacrifice this token: Draw a card.', [
    {
      kind: 'activated',
      cost: [
        { kind: 'mana', symbols: ['2'] },
        { kind: 'sacrifice', what: { kind: 'this' } },
      ],
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ]),
  // CR 111.10s: "{1}, {T}, Sacrifice this token: Target creature you control explores. Activate only as a sorcery."
  Map: artifactToken(
    'Map',
    '{1}, {T}, Sacrifice this token: Target creature you control explores. Activate only as a sorcery.',
    [
      {
        kind: 'activated',
        cost: [
          { kind: 'mana', symbols: ['1'] },
          { kind: 'tap' },
          { kind: 'sacrifice', what: { kind: 'this' } },
        ],
        targets: [
          {
            id: 'explorer',
            what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } },
          },
        ],
        effect: { kind: 'explore', objects: { kind: 'target', id: 'explorer' } },
        timing: 'sorcery',
      },
    ],
  ),
};

/**
 * The token of "Empower Jace N" (CR 701.71a, D-201): "a blue Jace planeswalker token with 0 loyalty, '[-1]: Surveil 1,' and '[-3]: Draw a card.'". A
 * token with no name of its own is named for its subtypes (CR 111.4), so it is Jace; it has no mana cost and is not legendary. Its loyalty counters
 * come from the effect (a loyalty of 0 means it enters with none).
 */
export const JACE_TOKEN: TokenDefinition = {
  name: 'Jace',
  manaCost: null,
  supertypes: [],
  types: ['planeswalker'],
  subtypes: ['Jace'],
  colors: ['U'],
  power: null,
  toughness: null,
  loyalty: 0,
  defense: null,
  oracleText: '[\u22121]: Surveil 1.\n[\u22123]: Draw a card.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: -1 }],
      effect: { kind: 'surveil', count: 1 },
    },
    {
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: -3 }],
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
};
