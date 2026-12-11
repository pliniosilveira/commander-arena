// Harold and Bob, First Numens (Fallout, Mutant Menace deck): "When ~ dies, if it was a creature, return it to the battlefield. It's an Aura enchantment with enchant Forest you control
// and "Enchanted Forest has '{T}: Add three mana of any one color. You get two rad counters.'" ~ loses all other abilities." (`moveToZone.asAura`).
// Pins: CR 303.4f and 303.4g (the Aura chooses what it enchants as it enters, among what its new enchant ability allows; with nothing to enchant it stays in the graveyard), CR 613.1d
// and 613.1f (an Aura enchantment, no other types or subtypes; only the abilities the effect gives), CR 303.4c (the Aura leaves with the Forest), CR 400.7 (a new object each time).
// Cards: the SYNTHETIC cards of this file and the real Forest, Lightning Bolt and Murder.
import { describe, expect, test } from 'vitest';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const NUMEN = 'SYNTHETIC Returning Numen';
const BLAST = 'SYNTHETIC Land Blast';
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

/** "Enchanted Forest has '{T}: Add three mana of any one color. You get two rad counters.'" */
const GIVES_MANA: Ability = {
  kind: 'static',
  static: {
    kind: 'grantAbility',
    subject: { kind: 'attached', types: ['land'], subtypes: ['Forest'] },
    ability: {
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'anyColor', count: 3 },
      also: [{ kind: 'gainRad', player: { kind: 'you' }, amount: 2 }],
    },
  },
};

const numen = (overrides: { readonly asAura?: boolean } = {}): CardDefinition =>
  singleFaceCard({
    name: NUMEN,
    manaCost: ['2', 'G'],
    supertypes: ['legendary'],
    types: ['creature'],
    subtypes: ['Treefolk', 'Mutant'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 3,
    toughness: 3,
    oracleText: 'SYNTHETIC reach and a return as an Aura',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'reach' } },
      {
        kind: 'triggered',
        trigger: { kind: 'dies', what: { kind: 'this' } },
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'triggerCard' },
          to: 'battlefield',
          controller: 'you',
          ...(overrides.asAura === false
            ? {}
            : {
                asAura: {
                  enchant: {
                    kind: 'enchant',
                    filter: { subtypes: ['Forest'], controller: 'you' },
                  },
                  abilities: [GIVES_MANA],
                },
              }),
        },
      },
    ],
  });

const blast = singleFaceCard({
  name: BLAST,
  manaCost: ['R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC destroy target land',
  abilities: [],
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['land'] } } },
    ],
    effect: { kind: 'destroy', objects: { kind: 'target', id: 't1' } },
  },
});

const board = (forests: number, extra: readonly string[] = [], pool = 'R') => {
  const b = scenario()
    .define(numen())
    .define(blast)
    .seat(0)
    .pool(pool)
    .hand('Lightning Bolt', BLAST)
    .library(...LIBRARY)
    .battlefield(NUMEN, { label: 'numen' });
  for (let i = 0; i < forests; i += 1) b.battlefield('Forest', { label: `forest${i}` });
  for (const name of extra) b.battlefield(name);
  return b
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
};

const kill = (g: ReturnType<typeof board>) => {
  g.act(0).cast('Lightning Bolt', { pay: true, targets: ['numen'] });
  g.passAll();
};

describe('a creature that returns to the battlefield as an Aura (CR 303.4f, 613.1d, 613.1f)', () => {
  test('the card validates, and asAura needs a move to the battlefield', () => {
    expect(validateCard(numen())).toEqual([]);
    const bad = singleFaceCard({
      name: 'SYNTHETIC Bad Numen',
      manaCost: ['G'],
      types: ['creature'],
      colors: ['G'],
      colorIdentity: ['G'],
      power: 1,
      toughness: 1,
      oracleText: '',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'dies', what: { kind: 'this' } },
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'triggerCard' },
            to: 'hand',
            asAura: { enchant: { kind: 'enchant', filter: {} }, abilities: [] },
          },
        },
      ],
    });
    expect(validateCard(bad)).not.toEqual([]);
  });

  test('it returns as an Aura enchantment attached to the only Forest, with only the given abilities', () => {
    const g = board(1);
    kill(g);
    g.expect.zone(NUMEN, 'battlefield', { seat: 0 });
    g.expect.attached(NUMEN, 'forest0');
    const view = derive(g.state, g.object(NUMEN));
    expect(view.types).toEqual(['enchantment']);
    expect(view.subtypes).toEqual(['Aura']);
    expect(view.supertypes).toEqual(['legendary']);
    expect(view.colors).toEqual(['G']);
    // Reach is lost: no keyword, only the enchant ability and the grant remain.
    expect(view.abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'reach')).toBe(
      false,
    );
    expect(view.abilities.some((a) => a.kind === 'triggered')).toBe(false);
    expect(view.power).toBeNull();
  });

  test('with two Forests the controller chooses which one it enchants', () => {
    const g = board(2);
    kill(g);
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents('forest1');
    g.expect.attached(NUMEN, 'forest1');
    g.expect.zone(NUMEN, 'battlefield', { seat: 0 });
  });

  test('the enchanted Forest taps for three mana of one color and its controller gets two rad counters', () => {
    const g = board(1);
    kill(g);
    g.act(0).tapForMana('forest0', { ability: 1, color: 'R' });
    g.expect.pool(0, 'RRR');
    expect(g.state.seats[0]?.rad ?? 0).toBe(2);
  });

  test('another Forest, with no Aura on it, still taps for one green mana', () => {
    const g = board(2);
    kill(g);
    g.act(0).choosePermanents('forest0');
    g.act(0).tapForMana('forest1');
    g.expect.pool(0, 'G');
    expect(g.state.seats[0]?.rad ?? 0).toBe(0);
  });

  test('with no Forest to enchant it stays in the graveyard (CR 303.4g)', () => {
    const g = board(0, ['Plains']);
    kill(g);
    g.expect.zone(NUMEN, 'graveyard', { seat: 0 });
  });

  test('when the Forest is destroyed the Aura goes to the graveyard and does not return (CR 303.4c)', () => {
    const g = board(1, [], 'RR');
    kill(g);
    g.act(0).cast(BLAST, { pay: true, targets: ['forest0'] });
    g.passAll();
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.zone(NUMEN, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('without asAura the same effect returns it as the creature it was', () => {
    const g = scenario()
      .define(numen({ asAura: false }))
      .seat(0)
      .pool('R')
      .hand('Lightning Bolt')
      .library(...LIBRARY)
      .battlefield(NUMEN, { label: 'numen' })
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    kill(g);
    const view = derive(g.state, g.object(NUMEN));
    expect(view.types).toEqual(['creature']);
    expect(view.subtypes).toEqual(['Treefolk', 'Mutant']);
  });
});

describe('"Enchanted Forest" as the subject of a static ability (CR 303.4m, 205.3i)', () => {
  const HIDER = 'SYNTHETIC Forest Hider';
  const hider = singleFaceCard({
    name: HIDER,
    manaCost: ['G'],
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['G'],
    colorIdentity: ['G'],
    oracleText: 'SYNTHETIC Enchant land. Enchanted Forest has hexproof.',
    abilities: [
      { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['land'] } } },
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: { kind: 'attached', types: ['land'], subtypes: ['Forest'] },
          keyword: { kind: 'hexproof' },
        },
      },
    ],
  });
  const hasHexproof = (g: ReturnType<typeof onLand>, card: string) =>
    derive(g.state, g.object(card)).abilities.some(
      (a) => a.kind === 'keyword' && a.keyword.kind === 'hexproof',
    );
  const onLand = (land: string) =>
    scenario()
      .define(hider)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(land, { label: 'land' })
      .battlefield(HIDER, { attachedTo: 'land' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the host that is a Forest has the ability', () => {
    expect(hasHexproof(onLand('Forest'), 'land')).toBe(true);
  });

  test('a host that is another land type has nothing', () => {
    expect(hasHexproof(onLand('Mountain'), 'land')).toBe(false);
  });
});
