// "Exile an artifact or creature card from your hand or graveyard and put a cage counter on it" and "has all activated abilities of all cards you own in exile with cage counters on
// them. You may activate each of those abilities only once each turn." (CR 613.1f, 108.3, 122.1, 602.5b), a permanent that becomes a copy of a creature of the chosen type until end of
// turn (CR 707.2, 707.9b), and "each creature target player controls loses all abilities and becomes a blue Frog with base power and toughness 1/1" (CR 611.2c, 613.1f, 613.4b).
// The cards are SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition, Effect } from '../src/index';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const creature = (name: string, abilities: readonly Ability[], power = 1): CardDefinition =>
  singleFace({
    name,
    manaCost: ['1'],
    types: ['creature'],
    subtypes: ['Wizard'],
    colors: [],
    colorIdentity: [],
    power,
    toughness: power,
    oracleText: 'SYNTHETIC',
    abilities: [...abilities],
  });

const PUMP: Effect = {
  kind: 'modifyPt',
  objects: { kind: 'this' },
  power: 1,
  toughness: 0,
  duration: 'untilEndOfTurn',
};

const CAGE = creature(
  'SYNTHETIC Cage Master',
  [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      optional: true,
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            objects: {
              kind: 'choose',
              filter: {
                zone: 'hand',
                controller: 'you',
                anyOf: [{ types: ['artifact'] }, { types: ['creature'] }],
              },
              alsoGraveyard: true,
            },
            to: 'exile',
          },
          { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'cage', count: 1 },
        ],
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantActivatedAbilitiesOfLinkedExile',
        subject: { kind: 'this' },
        from: {},
        withCounter: 'cage',
        youOwn: true,
        oncePerTurnEach: true,
      },
    },
  ],
  4,
);

const PUMPER = creature('SYNTHETIC Pumper', [
  { kind: 'activated', cost: [{ kind: 'mana', symbols: ['0'] }], effect: PUMP },
]);
const PUMPER_TWO = creature('SYNTHETIC Other Pumper', [
  { kind: 'activated', cost: [{ kind: 'mana', symbols: ['0'] }], effect: PUMP },
]);
const EQUIPPED = singleFace({
  name: 'SYNTHETIC Caged Blade',
  manaCost: ['1'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'equip', cost: [{ kind: 'mana', symbols: ['0'] }] } },
  ],
});

const CARDS = [CAGE, PUMPER, PUMPER_TWO, EQUIPPED];
const C = CAGE.name;

const base = (seats = 2) => {
  let b = scenario({ seats });
  for (const card of CARDS) b = b.define(card);
  return b;
};

const activated = (g: ReturnType<ReturnType<typeof base>['build']>) =>
  derive(g.state, g.object(C)).abilities.flatMap((a, i) => (a.kind === 'activated' ? [i] : []));

describe('the cards are valid', () => {
  test('they validate', () => {
    for (const card of CARDS) expect(validateCard(card)).toEqual([]);
  });

  test('youOwn needs withCounter', () => {
    const bad = creature('SYNTHETIC Bad Master', [
      {
        kind: 'static',
        static: {
          kind: 'grantActivatedAbilitiesOfLinkedExile',
          subject: { kind: 'this' },
          from: {},
          youOwn: true,
        },
      },
    ]);
    expect(validateCard(bad)).not.toEqual([]);
  });
});

describe('the exile with a cage counter', () => {
  test('offers the artifact and creature cards of the hand and graveyard and exiles one with the counter', () => {
    const g = base()
      .seat(0)
      .pool('C')
      .hand(C, PUMPER.name, 'Forest')
      .graveyard(PUMPER_TWO.name, 'Lightning Bolt')
      .seat(1)
      .build();
    g.act(0).cast(C).pay();
    g.passAll();
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error(`expected chooseCards, got ${d?.kind}`);
    expect(d.legal.map((id) => g.state.objects[id]?.card).sort()).toHaveLength(2);
    g.act(0).chooseCards(PUMPER.name);
    g.expect.zone(PUMPER.name, 'exile');
    g.expect.counters(PUMPER.name, { cage: 1 });
  });

  test('saying no exiles nothing', () => {
    const g = base().seat(0).pool('C').hand(C, PUMPER.name).seat(1).build();
    g.act(0).cast(C).pay();
    g.passAll();
    g.act(0).decline();
    g.expect.zone(PUMPER.name, 'hand');
  });
});

describe('the abilities of the cards you own in exile with cage counters', () => {
  test('only your cards with the counter, each of them once each turn, two cards with the same ability are two abilities', () => {
    const g = base(3)
      .seat(0)
      .battlefield(C)
      .exile(PUMPER.name, { counters: { cage: 1 } })
      .exile(PUMPER_TWO.name, { counters: { cage: 1 } })
      .seat(1)
      .exile(PUMPER.name, { counters: { cage: 1 }, label: 'theirs' })
      .seat(2)
      .build();
    const at = activated(g);
    expect(at).toHaveLength(2);
    const [first, second] = at as [number, number];
    g.act(0).activate(C, { ability: first }).pay();
    g.passAll();
    expect(g.act(0).try.activate(C, { ability: first }).ok).toBe(false);
    g.act(0).activate(C, { ability: second }).pay();
    g.passAll();
    g.expect.pt(C, 6, 4);
  });

  test('a card without the counter, or that leaves exile, gives nothing', () => {
    const g = base().seat(0).battlefield(C).exile(PUMPER.name).seat(1).build();
    expect(activated(g)).toEqual([]);
  });

  test('a keyword that is an activated ability is one of them', () => {
    const g = base()
      .seat(0)
      .battlefield(C)
      .exile(EQUIPPED.name, { counters: { cage: 1 } })
      .seat(1)
      .build();
    expect(activated(g)).toHaveLength(1);
  });

  test('another player who controls it has only the abilities of the cards that player owns', () => {
    const g = base()
      .seat(0)
      .exile(PUMPER.name, { counters: { cage: 1 } })
      .seat(1)
      .seat(0)
      .battlefield(C, { controller: 1 })
      .build();
    expect(activated(g)).toEqual([]);
  });
});

const MIRROR = singleFace({
  name: 'SYNTHETIC Mirror',
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  abilities: [
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'creatureType' } },
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'battlefield',
              types: ['creature'],
              controller: 'you',
              chosenType: true,
            },
          },
        },
      ],
      effect: {
        kind: 'becomeCopy',
        objects: { kind: 'this' },
        of: { kind: 'target', id: 't1' },
        duration: 'untilEndOfTurn',
        addTypes: ['artifact'],
      },
    },
  ],
});

describe('a copy of a creature of the chosen type until end of turn', () => {
  test('the chosen creature type limits the targets, and the copy is an artifact as well until the turn ends', () => {
    let b = scenario().define(MIRROR).define(PUMPER).define(PUMPER_TWO);
    b = b
      .seat(0)
      .pool('C')
      .pool('C')
      .hand(MIRROR.name)
      .battlefield(PUMPER.name, PUMPER_TWO.name, 'Grizzly Bears')
      .library('Forest', 'Forest')
      .seat(1)
      .library('Forest', 'Forest');
    const g = b.build();
    g.act(0).cast(MIRROR.name).pay();
    g.passAll();
    g.act(0).chooseOption('Wizard');
    g.act(0).activate(MIRROR.name);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected targets');
    const legal = d.specs[0]?.legal.map((t) => (t.kind === 'object' ? g.object(t.id).card : null));
    expect(legal).toHaveLength(2);
    g.act(0).chooseTargets(PUMPER.name);
    g.act(0).payAuto();
    g.passAll();
    const copy = derive(g.state, g.object(MIRROR.name));
    expect(copy.types).toEqual(expect.arrayContaining(['artifact', 'creature']));
    expect(copy.name).toBe(PUMPER.name);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(derive(g.state, g.object('SYNTHETIC Mirror')).types).toEqual(['artifact']);
  });
});

const JEST = singleFace({
  name: 'SYNTHETIC Frog Jest',
  manaCost: ['1'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  spell: {
    targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'loseAllAbilities', objects: each(), duration: 'untilEndOfTurn' },
        { kind: 'setTypes', objects: each(), subtypes: ['Frog'], duration: 'untilEndOfTurn' },
        { kind: 'setColors', objects: each(), colors: ['U'], duration: 'untilEndOfTurn' },
        { kind: 'setPt', objects: each(), power: 1, toughness: 1, duration: 'untilEndOfTurn' },
      ],
    },
  },
});

function each() {
  return {
    kind: 'each',
    filter: {
      zone: 'battlefield',
      types: ['creature'],
      controlledBy: { kind: 'target', id: 't1' },
    },
  } as const;
}

describe('each creature target player controls loses all abilities and becomes a Frog', () => {
  test('only the creatures that player controls now, in a game of three', () => {
    const flyer = creature(
      'SYNTHETIC Flyer',
      [{ kind: 'keyword', keyword: { kind: 'flying' } }],
      3,
    );
    const g = scenario({ seats: 3 })
      .define(JEST)
      .define(flyer)
      .seat(0)
      .pool('C')
      .hand(JEST.name)
      .battlefield(flyer.name, { label: 'mine' })
      .seat(1)
      .battlefield(flyer.name, { label: 'theirs', counters: { '+1/+1': 1 } })
      .seat(2)
      .battlefield(flyer.name, { label: 'third' })
      .build();
    g.act(0)
      .cast(JEST.name, { targets: [{ player: 1 }] })
      .pay();
    g.passAll();
    const frog = derive(g.state, g.object('theirs'));
    expect(frog.abilities).toEqual([]);
    expect(frog.subtypes).toEqual(['Frog']);
    expect(frog.colors).toEqual(['U']);
    expect([frog.power, frog.toughness]).toEqual([2, 2]);
    expect(derive(g.state, g.object('mine')).power).toBe(3);
    expect(derive(g.state, g.object('third')).abilities).toHaveLength(1);
  });
});
