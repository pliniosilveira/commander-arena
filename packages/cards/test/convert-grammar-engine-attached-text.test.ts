// Fallout Scrappy Survivors deck, group "text about enchanted and equipped permanents": SYNTHETIC cards that carry the real Oracle wording of Animal Friend (a quoted trigger whose count
// is "each Aura and Equipment attached to this creature other than [the Aura]"), Gunner Conscript ("When this creature dies, if it was enchanted/equipped"), Cass, Hand of Vengeance
// (the same, of a trigger for this creature or another) and Dogmeat, Ever Loyal ("a creature you control that's enchanted or equipped"), read through the grammar only and played through
// applyAction. Pins: CR 113.6 and 613.1f (an ability a static ability gives, and the permanent that gives it), CR 303.4 and 301.5 (what is attached), CR 603.10a and 113.7a (a dies
// trigger looks back at what was attached as it left), CR 603.4 (the intervening "if" is checked again as the ability resolves, when the Aura is already in the graveyard).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const PLAIN_AURA = parsed('SYNTHETIC Plain Aura', 'Enchantment — Aura', 'Enchant creature', {
  manaCost: '{W}',
  colors: ['W'],
});
const OTHER_AURA = parsed('SYNTHETIC Other Aura', 'Enchantment — Aura', 'Enchant creature', {
  manaCost: '{W}',
  colors: ['W'],
});
const BLADE = parsed('SYNTHETIC Blade', 'Artifact — Equipment', 'Equip {1}', { manaCost: '{1}' });
const ANIMAL_FRIEND = parsed(
  'SYNTHETIC Animal Friend',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature has "Whenever this creature attacks, create a 1/1 green Squirrel creature token. Put a +1/+1 counter on that token for each Aura and Equipment attached to this creature other than SYNTHETIC Animal Friend."',
  { manaCost: '{1}{G}', colors: ['G'] },
);
const GUNNER = parsed(
  'SYNTHETIC Gunner Conscript',
  'Creature — Human Mercenary',
  'Trample\nThis creature gets +1/+1 for each Aura and Equipment attached to it.\nWhen this creature dies, if it was enchanted, create a Treasure token.\nWhen this creature dies, if it was equipped, create a Treasure token.',
  { manaCost: '{1}{R}', colors: ['R'], power: '1', toughness: '1' },
);
const CASS = parsed(
  'SYNTHETIC Cass',
  'Legendary Creature — Human Ranger',
  'Vigilance\nWhenever ~ or another creature you control dies, if it was enchanted or equipped, draw a card.',
  { manaCost: '{1}{R}{W}', colors: ['R', 'W'], power: '3', toughness: '3' },
);
const DOGMEAT = parsed(
  'SYNTHETIC Dogmeat',
  'Legendary Creature — Dog',
  "Whenever a creature you control that's enchanted or equipped attacks, create a Treasure token.",
  { manaCost: '{3}{G}', colors: ['G'], power: '3', toughness: '3' },
);
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('every card is supported and validates', () => {
  test.each([ANIMAL_FRIEND, GUNNER, CASS, DOGMEAT])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Animal Friend: "for each Aura and Equipment attached to this creature other than [the Aura]"', () => {
  const build = (attachments: readonly CardDefinition[]) => {
    const b = scenario()
      .define(ANIMAL_FRIEND)
      .define(PLAIN_AURA)
      .define(OTHER_AURA)
      .define(BLADE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(ANIMAL_FRIEND.name, { attachedTo: BEARS });
    for (const a of attachments) b.battlefield(a.name, { attachedTo: BEARS });
    return b
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  };
  const attack = (g: ReturnType<typeof build>) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.passAll();
  };

  test('alone, the Squirrel gets no counter: the Aura that gave the ability does not count', () => {
    const g = build([]);
    attack(g);
    g.expect.zone('Squirrel', 'battlefield', { seat: 0, count: 1 });
    g.expect.counters('Squirrel', {});
    g.expect.pt('Squirrel', 1, 1);
  });

  test('another Aura and an Equipment each add a +1/+1 counter, the first Aura still left out', () => {
    const g = build([OTHER_AURA, BLADE]);
    attack(g);
    g.expect.zone('Squirrel', 'battlefield', { seat: 0, count: 1 });
    g.expect.counters('Squirrel', { '+1/+1': 2 });
    g.expect.pt('Squirrel', 3, 3);
  });

  test('the count is of the creature that has the ability, not of anything else', () => {
    const g = scenario()
      .define(ANIMAL_FRIEND)
      .define(OTHER_AURA)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BEARS, 'Llanowar Elves')
      .battlefield(ANIMAL_FRIEND.name, { attachedTo: BEARS })
      .battlefield(OTHER_AURA.name, { attachedTo: 'Llanowar Elves' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.passAll();
    g.expect.counters('Squirrel', {});
  });
});

describe('Gunner Conscript: "When this creature dies, if it was enchanted / equipped, create a token"', () => {
  const dies = (...attached: readonly CardDefinition[]) => {
    const b = scenario()
      .define(GUNNER)
      .define(PLAIN_AURA)
      .define(OTHER_AURA)
      .define(BLADE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(GUNNER.name);
    for (const a of attached) b.battlefield(a.name, { attachedTo: GUNNER.name });
    const g = b
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    // The Aura and the Equipment give nothing; Gunner Conscript gets +1/+1 for each, so three damage kills it with both.
    g.act(1).cast(BOLT, { targets: [GUNNER.name], pay: true });
    return g;
  };

  test('with no Aura and no Equipment nothing is created', () => {
    const g = dies();
    g.passAll();
    g.expect.zone(GUNNER.name, 'graveyard', { seat: 0 });
    g.expect.zone('Treasure', 'battlefield', { count: 0 });
  });

  test('an Aura: one token, though the Aura is in the graveyard by the time the ability resolves (CR 603.4, 603.10a)', () => {
    const g = dies(PLAIN_AURA);
    g.passAll();
    g.expect.zone(GUNNER.name, 'graveyard', { seat: 0 });
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
  });

  test('an Equipment: one token, and the Equipment stays on the battlefield', () => {
    const g = dies(BLADE);
    g.passAll();
    g.expect.zone(GUNNER.name, 'graveyard', { seat: 0 });
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
    g.expect.zone(BLADE.name, 'battlefield', { seat: 0 });
  });

  test('an Aura and an Equipment: both abilities trigger, two tokens', () => {
    const g = dies(PLAIN_AURA, BLADE);
    g.passAll();
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 2 });
  });
});

describe('Cass: "Whenever this or another creature you control dies, if it was enchanted or equipped"', () => {
  const kill = (target: string, host: string, attachments: readonly CardDefinition[]) => {
    const b = scenario()
      .define(CASS)
      .define(PLAIN_AURA)
      .define(BLADE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(CASS.name, BEARS);
    for (const a of attachments) b.battlefield(a.name, { attachedTo: host });
    const g = b
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(BOLT, { targets: [target], pay: true });
    return g;
  };

  test('another creature you control that was enchanted dies: draw', () => {
    const g = kill(BEARS, BEARS, [PLAIN_AURA]);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
  });

  test('another creature you control that was equipped dies: draw', () => {
    const g = kill(BEARS, BEARS, [BLADE]);
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('another creature with nothing attached dies: no draw', () => {
    const g = kill(BEARS, CASS.name, [PLAIN_AURA]);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 0);
  });

  test('Cass itself, enchanted, dies: draw', () => {
    const g = scenario()
      .define(CASS)
      .define(PLAIN_AURA)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(CASS.name)
      .battlefield(PLAIN_AURA.name, { attachedTo: CASS.name })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(BOLT, { targets: [CASS.name], pay: true });
    g.passAll();
    g.expect.zone(CASS.name, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
  });
});

describe('Dogmeat: "Whenever a creature you control that\'s enchanted or equipped attacks"', () => {
  const attackWith = (host: string | null, attachments: readonly CardDefinition[]) => {
    const b = scenario()
      .define(DOGMEAT)
      .define(PLAIN_AURA)
      .define(BLADE)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DOGMEAT.name, BEARS);
    for (const a of attachments) b.battlefield(a.name, { attachedTo: host ?? BEARS });
    const g = b
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.passAll();
    return g;
  };

  test('an enchanted attacker: a token', () => {
    attackWith(BEARS, [PLAIN_AURA]).expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
  });

  test('an equipped attacker: a token', () => {
    attackWith(BEARS, [BLADE]).expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
  });

  test('enchanted and equipped is one attacker, one token', () => {
    attackWith(BEARS, [PLAIN_AURA, BLADE]).expect.zone('Treasure', 'battlefield', {
      seat: 0,
      count: 1,
    });
  });

  test('a bare attacker: no token', () => {
    attackWith(null, []).expect.zone('Treasure', 'battlefield', { count: 0 });
  });
});

describe('the new words are refused where the engine would not know what to read', () => {
  test('"other than ¤" outside a granted ability is not supported', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Bad Count',
        typeLine: 'Creature — Test',
        power: '1',
        toughness: '1',
        oracleText:
          'Whenever SYNTHETIC Bad Count attacks, create a 1/1 green Squirrel creature token. Put a +1/+1 counter on that token for each Aura and Equipment attached to ¤ other than ¤.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('a static ability cannot name "enchanted or equipped" in its group', () => {
    const base = DOGMEAT.faces[0];
    if (base === undefined) throw new Error('no face');
    const bad: CardDefinition = {
      ...DOGMEAT,
      faces: [
        {
          ...base,
          abilities: [
            {
              kind: 'static',
              static: {
                kind: 'modifyPt',
                subject: {
                  kind: 'filter',
                  filter: { types: ['creature'], controller: 'you', enchantedOrEquipped: true },
                },
                power: 1,
                toughness: 1,
              },
            },
          ],
        },
      ],
    };
    expect(JSON.stringify(validateCard(bad))).toMatch(/cannot be named by the kind of permanent/);
  });
});
