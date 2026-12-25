// Three cards of the Devour for Power deck, as SYNTHETIC cards defined here: a permanent whose counters stay on it as it moves (static `keepsCounters`, the shape of
// Skullbriar), a creature whose combat damage to a player is replaced by counters and milling (replacement `damageMill` with `itself`, the shape of Szadek) and a land that
// becomes a creature with a given power and toughness ability (the shape of Svogthos). Pins: CR 614.1a, 614.6 (replacement), CR 120.3 (the damage is not dealt), CR 122.6
// (retained counters are not put on again), CR 604.3a, 613.4b, 613.4c (a given ability sets base power and toughness in layer 7b, counters add on top).
import { describe, expect, test } from 'vitest';
import { kw, singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, Effect } from '../src/index';
import { getView, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { chooseOptionDecision } from './pending-helpers';

const FILLER = Array.from({ length: 20 }, () => 'Island');
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

const BRIAR = singleFace({
  name: 'SYNTHETIC Walking Briar',
  manaCost: ['B', 'G'],
  types: ['creature'],
  subtypes: ['Zombie', 'Elemental'],
  supertypes: ['legendary'],
  colors: ['B', 'G'],
  colorIdentity: ['B', 'G'],
  power: 1,
  toughness: 1,
  oracleText: 'Haste',
  abilities: [
    kw('haste'),
    { kind: 'static', static: { kind: 'keepsCounters', subject: { kind: 'this' } } },
  ],
});

/** SYNTHETIC: a creature card with no ability, to see that the counters of an ordinary card go. */
const PLAIN = singleFace({
  name: 'SYNTHETIC Plain Wight',
  manaCost: ['B'],
  types: ['creature'],
  subtypes: ['Zombie'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 1,
  toughness: 1,
  oracleText: '',
  abilities: [],
});

const spellOn = (name: string, effect: Effect) =>
  singleFace({
    name,
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: name,
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect,
    },
  });
const T1 = { kind: 'target', id: 't1' } as const;
const BOUNCE = spellOn('SYNTHETIC Unsummon', {
  kind: 'moveToZone',
  objects: T1,
  to: 'hand',
} as never);
const FLICKER = spellOn('SYNTHETIC Flicker', {
  kind: 'sequence',
  effects: [
    { kind: 'exile', objects: T1 },
    { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'battlefield' },
  ],
} as never);
const STRIP = spellOn('SYNTHETIC Strip', {
  kind: 'sequence',
  effects: [
    { kind: 'loseAllAbilities', objects: T1, duration: 'untilEndOfTurn' },
    { kind: 'destroy', objects: T1 },
  ],
} as never);
const TUCK = spellOn('SYNTHETIC Tuck', {
  kind: 'moveToZone',
  objects: T1,
  to: 'library',
  position: 'bottom',
} as never);

const BANISH = spellOn('SYNTHETIC Banish', { kind: 'exile', objects: T1 } as never);

const SPELLS = [BOUNCE, FLICKER, STRIP, TUCK, BANISH];

const counterGame = (counters: Readonly<Record<string, number>> = { '+1/+1': 2 }) => {
  let s = scenario().define(BRIAR).define(PLAIN);
  for (const spell of SPELLS) s = s.define(spell);
  return s
    .seat(0)
    .battlefield(BRIAR.name, { counters })
    .battlefield(PLAIN.name, { counters: { '+1/+1': 2 } })
    .battlefield('Mountain', 'Plains', 'Island', 'Island', 'Island', 'Swamp', 'Forest')
    .hand(BOLT, BANISH.name, BOUNCE.name, FLICKER.name, STRIP.name, TUCK.name)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0 });
};

type Game = ReturnType<ReturnType<typeof counterGame>['build']>;
const find = (g: Game, zone: 'graveyard' | 'exile' | 'command', name: string) => {
  const view = getView(g.state, 0);
  const all = zone === 'exile' ? view.exile : (view.seats[0]?.[zone] ?? []);
  return all.find((o) => o.name === name);
};

describe('counters that remain', () => {
  test('the cards are valid; keepsCounters is only about the permanent itself', () => {
    expect(validateCard(BRIAR)).toEqual([]);
    const bad: Ability = {
      kind: 'static',
      static: { kind: 'keepsCounters', subject: { kind: 'attached' } },
    } as never;
    expect(
      validateCard({ ...BRIAR, faces: [{ ...BRIAR.faces[0], abilities: [bad] }] } as never).length,
    ).toBeGreaterThan(0);
  });

  test('in the graveyard the counters stay, the power and toughness show them, and they are not put again', () => {
    const g = counterGame().build();
    g.act(0).cast(BANISH.name, { targets: [PLAIN.name], pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [BRIAR.name], pay: true });
    g.passAll();
    // 3/3 with two counters, so the Bolt's 3 damage kills it (CR 704.5g).
    const dead = find(g, 'graveyard', BRIAR.name);
    expect(dead?.counters).toEqual({ '+1/+1': 2 });
    expect([dead?.power, dead?.toughness]).toEqual([3, 3]);
    expect(g.events.filter((e) => e.kind === 'counterAdded')).toEqual([]);
    expect(find(g, 'exile', PLAIN.name)?.counters).toEqual({});
  });

  test('every kind of counter stays in exile', () => {
    const g = counterGame({ '+1/+1': 1, charge: 3 }).build();
    g.act(0).cast(BANISH.name, { targets: [BRIAR.name], pay: true });
    g.passAll();
    expect(find(g, 'exile', BRIAR.name)?.counters).toEqual({ '+1/+1': 1, charge: 3 });
  });

  test('a card that goes to a hand or a library loses them', () => {
    for (const [spell, zone] of [
      [BOUNCE.name, 'hand'],
      [TUCK.name, 'library'],
    ] as const) {
      const g = counterGame().build();
      g.act(0).cast(spell, { targets: [BRIAR.name], pay: true });
      g.passAll();
      const left = Object.values(g.state.objects).filter(
        (o) => o.zone === zone && Object.keys(o.counters).length > 0,
      );
      expect(left).toEqual([]);
    }
  });

  test('a permanent that comes back from exile has the same counters, not doubled ones', () => {
    const g = counterGame().build();
    g.act(0).cast(FLICKER.name, { targets: [BRIAR.name], pay: true });
    g.passAll();
    g.expect.counters(BRIAR.name, { '+1/+1': 2 });
    g.expect.pt(BRIAR.name, 3, 3);
  });

  test('a card that lost its abilities keeps none (CR 613.1f, the ruling on Yixlid Jailer and Humility)', () => {
    const g = counterGame().build();
    g.act(0).cast(STRIP.name, { targets: [BRIAR.name], pay: true });
    g.passAll();
    expect(find(g, 'graveyard', BRIAR.name)?.counters).toEqual({});
  });

  test('a commander keeps its counters through the command zone and enters with them', () => {
    const g = scenario()
      .define(BRIAR)
      .seat(0)
      .battlefield(BRIAR.name, { commander: true, counters: { '+1/+1': 2 } })
      .battlefield('Swamp', 'Forest', 'Swamp', 'Forest', 'Mountain')
      .hand(BOLT)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [BRIAR.name], pay: true });
    g.passAll();
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    expect(find(g, 'command', BRIAR.name)?.counters).toEqual({ '+1/+1': 2 });
    expect([find(g, 'command', BRIAR.name)?.power]).toEqual([3]);
    g.act(0).cast(BRIAR.name, { pay: true });
    g.passAll();
    g.expect.counters(BRIAR.name, { '+1/+1': 2 });
    g.expect.pt(BRIAR.name, 3, 3);
  });
});

/** SYNTHETIC: a 5/5 flyer whose combat damage to a player is replaced (the shape of Szadek). */
const SECRETS = singleFace({
  name: 'SYNTHETIC Secret Keeper',
  manaCost: ['3', 'U', 'U', 'B', 'B'],
  types: ['creature'],
  subtypes: ['Vampire'],
  supertypes: ['legendary'],
  colors: ['U', 'B'],
  colorIdentity: ['U', 'B'],
  power: 5,
  toughness: 5,
  oracleText: 'Flying',
  abilities: [
    kw('flying'),
    {
      kind: 'replacement',
      replacement: {
        kind: 'damageMill',
        sources: { controller: 'you' },
        combatOnly: true,
        itself: true,
        counters: '+1/+1',
      },
    },
  ],
});

/** SYNTHETIC: a 1/6 flyer with reach to block. */
const WALL = singleFace({
  name: 'SYNTHETIC Sky Wall',
  manaCost: ['4', 'W'],
  types: ['creature'],
  subtypes: ['Wall'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 9,
  oracleText: 'Flying',
  abilities: [kw('flying')],
});

const attack = (seats: number) => {
  let s = scenario({ seats })
    .define(SECRETS)
    .define(WALL)
    .seat(0)
    .battlefield(SECRETS.name, BEARS)
    .library(...FILLER);
  for (let i = 1; i < seats; i++) s = s.seat(i as 1 | 2).library(...FILLER);
  return s;
};

describe('combat damage replaced by counters on the creature and milling', () => {
  test('the card is valid; the flags are refused when not their values', () => {
    expect(validateCard(SECRETS)).toEqual([]);
    for (const bad of [{ itself: false }, { counters: '-1/-1' }]) {
      const ability = SECRETS.faces[0]?.abilities[1] as { replacement: object };
      const card = {
        ...SECRETS,
        faces: [
          {
            ...SECRETS.faces[0],
            abilities: [{ ...ability, replacement: { ...ability.replacement, ...bad } }],
          },
        ],
      };
      expect(validateCard(card as never).length).toBeGreaterThan(0);
    }
  });

  test('with three seats: no damage, counters on it, and only the player attacked mills that many', () => {
    const g = attack(3).at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: SECRETS.name, target: { player: 2 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(2, 40);
    g.expect.librarySize(2, 15);
    g.expect.librarySize(1, 20);
    g.expect.librarySize(0, 20);
    g.expect.counters(SECRETS.name, { '+1/+1': 5 });
    g.expect.pt(SECRETS.name, 10, 10);
  });

  test('only its own damage: another creature of its controller deals damage as usual', () => {
    const g = attack(2).at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
    g.expect.librarySize(1, 20);
    g.expect.counters(SECRETS.name, {});
  });

  test('damage to a blocker is not replaced', () => {
    const g = attack(2).seat(1).battlefield(WALL.name).at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([SECRETS.name]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: WALL.name, attacker: SECRETS.name }]);
    g.advanceTo('endOfCombat');
    g.expect.damage(WALL.name, 5);
    g.expect.librarySize(1, 20);
    g.expect.counters(SECRETS.name, {});
  });
});

describe('the counters of the replacement and other effects', () => {
  test('a counter bonus applies to the counters put on it, and a shield and the replacement ask the damaged player for the order (CR 616.1)', () => {
    const g = attack(2)
      .seat(0)
      .battlefield('SYNTHETIC Growth Scales')
      .seat(1)
      .battlefield('Plains', 'Plains')
      .hand('SYNTHETIC Shield Five')
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast('SYNTHETIC Shield Five[0]', { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack([SECRETS.name]);
    g.advanceTo('combatDamage');
    const d = chooseOptionDecision(g);
    const own = d.options.find((o) => o.startsWith('mill:'));
    g.act(1).chooseOption(own ?? '');
    g.advanceTo('endOfCombat');
    g.expect.librarySize(1, 15);
    g.expect.counters(SECRETS.name, { '+1/+1': 6 });
  });
});

/** SYNTHETIC: a land that becomes a creature whose power and toughness count the creature cards in your graveyard (the shape of Svogthos). */
const TOMB = singleFace({
  name: 'SYNTHETIC Restless Grove',
  manaCost: null,
  types: ['land'],
  colors: [],
  colorIdentity: ['B', 'G'],
  oracleText: '',
  abilities: [
    {
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'fixed', mana: ['C'] },
    } as never,
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['3', 'B', 'G'] }],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'setTypes',
            objects: { kind: 'this' },
            types: ['creature'],
            subtypes: ['Plant', 'Zombie'],
            additive: true,
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'setColors',
            objects: { kind: 'this' },
            colors: ['B', 'G'],
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'grantAbility',
            objects: { kind: 'this' },
            abilities: [
              {
                kind: 'static',
                static: {
                  kind: 'characteristicPt',
                  power: {
                    kind: 'countOf',
                    filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
                  },
                  toughness: {
                    kind: 'countOf',
                    filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
                  },
                },
              },
            ],
            duration: 'untilEndOfTurn',
          },
        ],
      },
    } as never,
  ],
});

describe('a land that becomes a creature with a given power and toughness ability', () => {
  test('black and green Plant Zombie, counting the cards of its controller only, with counters on top, until end of turn', () => {
    const g = scenario({ seats: 3 })
      .define(TOMB)
      .define(PLAIN)
      .seat(0)
      .battlefield(TOMB.name, { counters: { '+1/+1': 1 } })
      .battlefield('Swamp', 'Forest', 'Swamp', 'Forest', 'Mountain')
      .graveyard(PLAIN.name, BEARS, 'Island')
      .library(...FILLER)
      .seat(1)
      .graveyard(BEARS, BEARS, BEARS)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(TOMB.name, { pay: true });
    g.passAll();
    g.expect.pt(TOMB.name, 3, 3);
    g.expect.derived(TOMB.name, {
      types: ['land', 'creature'],
      subtypes: ['Plant', 'Zombie'],
      colors: ['B', 'G'],
    });
    g.advanceTo('end');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(TOMB.name, { types: ['land'] });
  });
});
