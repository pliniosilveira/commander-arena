// Wade into Battle deck group B: a life total that becomes the highest one (CR 119.5), "activated abilities can't be activated unless they're mana abilities"
// (CR 602.5, 605.1a) and a static prevention of the damage a spell would deal to an opponent, with tokens for the damage prevented (CR 615.5).
// Cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardDefinition } from '../src/index';
import { getLegalActions, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const PLAINS = 'Plains';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => PLAINS);

const EQUALIZER: CardDefinition = singleFace({
  name: 'SYNTHETIC Life Equalizer',
  manaCost: ['W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: "Each player's life total becomes the highest life total among all players.",
  spell: {
    effect: {
      kind: 'setLifeTotal',
      player: { kind: 'eachPlayer' },
      amount: { kind: 'greatestLifeTotal', players: { kind: 'eachPlayer' } },
    },
  },
});

const FETTERS: CardDefinition = singleFace({
  name: 'SYNTHETIC Manacles',
  manaCost: ['W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    "Enchant permanent\nEnchanted permanent's activated abilities can't be activated unless they're mana abilities.",
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { zone: 'battlefield' } } },
    {
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'attached' },
        restriction: 'cantActivateNonManaAbilities',
      },
    },
  ],
});

const SPARKER: CardDefinition = singleFace({
  name: 'SYNTHETIC Sparking Elf',
  manaCost: ['G'],
  types: ['creature'],
  subtypes: ['Elf'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 1,
  oracleText: '{T}: Add {G}.\n{0}: Draw a card.',
  abilities: [
    {
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'fixed', mana: ['G'] },
    },
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});

const SPARK_TOKEN = {
  name: 'SYNTHETIC Shaman',
  manaCost: null,
  supertypes: [],
  types: ['creature'],
  subtypes: ['Shaman'],
  colors: ['R'],
  power: 3,
  toughness: 1,
  loyalty: null,
  defense: null,
  oracleText: '',
  abilities: [{ kind: 'keyword', keyword: { kind: 'haste' } }],
} as const;

const PEACEMAKER: CardDefinition = singleFace({
  name: 'SYNTHETIC Peacemaker',
  manaCost: ['R'],
  types: ['creature'],
  subtypes: ['Elemental'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText:
    'If a spell you control would deal damage to an opponent, prevent that damage. Create a 3/1 red Shaman creature token with haste for each 1 damage prevented this way.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'preventDamageAround',
        scope: 'all',
        events: 'dealtByYourSpellsToOpponents',
        perPrevented: { token: { kind: 'custom', definition: SPARK_TOKEN } },
      },
    },
  ],
});

const PINGER: CardDefinition = singleFace({
  name: 'SYNTHETIC Pinger',
  manaCost: ['R'],
  types: ['creature'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 1,
  toughness: 1,
  oracleText: '{0}: This creature deals 1 damage to each opponent.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      effect: { kind: 'dealDamage', amount: 1, to: { kind: 'eachOpponent' } },
    },
  ],
});

const NO_PREVENT: CardDefinition = singleFace({
  name: 'SYNTHETIC Unstoppable',
  manaCost: ['R'],
  types: ['enchantment'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: "Damage can't be prevented.",
  abilities: [{ kind: 'static', static: { kind: 'damageCantBePrevented' } }],
});

const AMPLIFIER: CardDefinition = singleFace({
  name: 'SYNTHETIC Amplifier',
  manaCost: ['R'],
  types: ['enchantment'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText:
    'If a source you control would deal damage to an opponent, it deals that much damage plus 2 instead.',
  abilities: [
    {
      kind: 'replacement',
      replacement: { kind: 'damageBonus', sources: { controller: 'you' }, amount: 2 },
    },
  ],
});

type G = ReturnType<ReturnType<typeof scenario>['build']>;
const shamans = (g: G) =>
  g.view(0).battlefield.filter((o) => o.name === 'SYNTHETIC Shaman' && o.isToken);

describe('the cards validate', () => {
  test('all the new nodes are executable', () => {
    for (const card of [EQUALIZER, FETTERS, SPARKER, PEACEMAKER, PINGER]) {
      expect(validateCard(card)).toEqual([]);
    }
  });
});

describe("each player's life total becomes the highest (CR 119.5)", () => {
  test('every player of three gains the difference; the highest one gets no event', () => {
    const g = scenario({ seats: 3 })
      .define(EQUALIZER)
      .seat(0)
      .life(4)
      .hand('SYNTHETIC Life Equalizer')
      .battlefield(PLAINS)
      .seat(1)
      .life(21)
      .seat(2)
      .life(11)
      .build();
    g.act(0).cast('SYNTHETIC Life Equalizer', { pay: true });
    g.passAll();
    g.expect.life(0, 21);
    g.expect.life(1, 21);
    g.expect.life(2, 21);
    g.expect.noEvent({ kind: 'lifeChanged', seat: 1 });
  });
});

describe("can't activate, except mana abilities (CR 602.5, 605.1a)", () => {
  const board = (attached: boolean) => {
    const b = scenario()
      .define(FETTERS)
      .define(SPARKER)
      .seat(0)
      .battlefield('SYNTHETIC Sparking Elf');
    return (
      attached ? b.battlefield('SYNTHETIC Manacles', { attachedTo: 'SYNTHETIC Sparking Elf' }) : b
    )
      .seat(1)
      .build();
  };

  test('the other ability is offered without the Aura and refused with it; the mana ability stays', () => {
    const name = 'SYNTHETIC Sparking Elf';
    const free = board(false);
    const bound = board(true);
    const offers = (g: G, kind: 'activate' | 'activateAbility') =>
      getLegalActions(g.state, 0).filter(
        (a) =>
          (a.kind === 'activate' && kind === a.kind && a.object === g.object(name).id) ||
          (a.kind === 'activateAbility' && kind === a.kind && a.source === g.object(name).id),
      ).length;
    expect(offers(free, 'activate')).toBe(1);
    expect(offers(bound, 'activate')).toBe(0);
    expect(offers(bound, 'activateAbility')).toBe(1);
  });
});

describe('damage a spell you control would deal to an opponent is prevented (CR 615.1, 615.5)', () => {
  test('a burn spell at the opponent makes tokens and costs no life', () => {
    const g = scenario({ seats: 3 })
      .define(PEACEMAKER)
      .seat(0)
      .battlefield('SYNTHETIC Peacemaker', 'Mountain')
      .hand(BOLT)
      .library(...LIBRARY)
      .seat(1)
      .seat(2)
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 40);
    expect(shamans(g)).toHaveLength(3);
  });

  test('a spell at a creature, at yourself, or an ability of a permanent is not prevented', () => {
    const g = scenario()
      .define(PEACEMAKER)
      .define(PINGER)
      .seat(0)
      .battlefield('SYNTHETIC Peacemaker', 'SYNTHETIC Pinger', 'Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .seat(1)
      .battlefield(BEARS)
      .build();
    g.act(0).cast(`${BOLT}[0]`, { targets: [BEARS], pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.act(0).activate('SYNTHETIC Pinger', { pay: true });
    g.passAll();
    g.expect.life(0, 37);
    g.expect.life(1, 39);
    expect(shamans(g)).toHaveLength(0);
  });

  test("an opponent's spell is not prevented", () => {
    const g = scenario()
      .define(PEACEMAKER)
      .seat(0)
      .battlefield('SYNTHETIC Peacemaker')
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
    expect(shamans(g)).toHaveLength(0);
  });

  test("an opponent's spell at another opponent is not prevented: it is not a spell you control (CR 109.4)", () => {
    const g = scenario({ seats: 3 })
      .define(PEACEMAKER)
      .seat(0)
      .battlefield('SYNTHETIC Peacemaker')
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(2)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
    expect(shamans(g)).toHaveLength(0);
  });

  test("damage that can't be prevented is dealt and makes no token (CR 615.12)", () => {
    const g = scenario()
      .define(PEACEMAKER)
      .define(NO_PREVENT)
      .seat(0)
      .battlefield('SYNTHETIC Peacemaker', 'SYNTHETIC Unstoppable', 'Mountain')
      .hand(BOLT)
      .seat(1)
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    expect(shamans(g)).toHaveLength(0);
  });

  test('with a damage bonus, the default order prevents first, which is best for the damaged opponent (CR 616.1)', () => {
    const g = scenario()
      .define(PEACEMAKER)
      .define(AMPLIFIER)
      .seat(0)
      .battlefield('SYNTHETIC Peacemaker', 'SYNTHETIC Amplifier', 'Mountain')
      .hand(BOLT)
      .seat(1)
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 40);
    expect(shamans(g)).toHaveLength(3);
  });
});
