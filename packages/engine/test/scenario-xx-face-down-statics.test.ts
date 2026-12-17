// A static ability that reads the face-down status (CR 708.2) and "as this enters, turn all other nontoken creatures face down" (CR 614.12, 708.2a, 708.2b).
// Group C of the Faceless Menace deck (issue 202): "Face-down creatures you control get +0/+1." and "~'s power and toughness are each equal to the number of face-down creatures on
// the battlefield." with "As ~ enters, turn all other nontoken creatures face down." Cards are SYNTHETIC and defined here.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { isFeatureSupported, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const WARD = 'SYNTHETIC Hidden Ward'; // {G}{U} enchantment: face-down creatures you control get +0/+1
const WEAVER = 'SYNTHETIC Veil Weaver'; // {3}{U}{U} */*: as it enters, turn all other nontoken creatures face down; P/T = face-down creatures on the battlefield
const RATS = 'SYNTHETIC Rat Call'; // {1}{B} sorcery: create a 1/1 Rat token
const MARKED = 'SYNTHETIC Veil Token Call'; // {1}{U} sorcery: create a 3/3 Weaver-like token that turns the other nontoken creatures face down as it enters
const RETURN = 'SYNTHETIC Mass Return'; // {2}{W} sorcery: return all creature cards from your graveyard to the battlefield
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4 reach
const MORPH_BEAR = 'SYNTHETIC Morph Bear'; // {2}{G}{G} 4/4, morph {1}{G}
const MORPH_GIVER = 'SYNTHETIC Morph Giver'; // {2}{W} 1/1, morph {W}
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const FACE_DOWN_YOURS = { types: ['creature'], controller: 'you', facing: 'down' } as const;
const FACE_DOWN_ANY = { types: ['creature'], facing: 'down' } as const;
const TURN_DOWN: Ability = {
  kind: 'replacement',
  replacement: { kind: 'asEntersTurnFaceDown', filter: { types: ['creature'], token: false } },
};

const ward = singleFace({
  name: WARD,
  manaCost: ['G', 'U'],
  types: ['enchantment'],
  colors: ['G', 'U'],
  colorIdentity: ['G', 'U'],
  oracleText: 'Face-down creatures you control get +0/+1.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'filter', filter: FACE_DOWN_YOURS },
        power: 0,
        toughness: 1,
      },
    },
  ],
});

const weaverAbilities: readonly Ability[] = [
  TURN_DOWN,
  {
    kind: 'static',
    static: {
      kind: 'characteristicPt',
      power: { kind: 'countOf', filter: FACE_DOWN_ANY },
      toughness: { kind: 'countOf', filter: FACE_DOWN_ANY },
    },
  },
];

const weaver = singleFace({
  name: WEAVER,
  manaCost: ['3', 'U', 'U'],
  types: ['creature'],
  subtypes: ['Illusion'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: '*',
  toughness: '*',
  oracleText:
    "As this creature enters, turn all other nontoken creatures face down.\nThis creature's power and toughness are each equal to the number of face-down creatures on the battlefield.",
  abilities: weaverAbilities,
});

const rats = singleFace({
  name: RATS,
  manaCost: ['1', 'B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText: 'Create a 1/1 black Rat creature token.',
  spell: {
    effect: {
      kind: 'createToken',
      token: {
        kind: 'custom',
        definition: {
          name: 'Rat',
          manaCost: null,
          supertypes: [],
          types: ['creature'],
          subtypes: ['Rat'],
          colors: ['B'],
          power: 1,
          toughness: 1,
          loyalty: null,
          defense: null,
          oracleText: '',
          abilities: [],
        },
      },
      count: 1,
    },
  },
});

const markedToken = singleFace({
  name: MARKED,
  manaCost: ['1', 'U'],
  types: ['sorcery'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Create a 3/3 blue Illusion creature token with "As this creature enters, turn all other nontoken creatures face down."',
  spell: {
    effect: {
      kind: 'createToken',
      token: {
        kind: 'custom',
        definition: {
          name: 'Illusion',
          manaCost: null,
          supertypes: [],
          types: ['creature'],
          subtypes: ['Illusion'],
          colors: ['U'],
          power: 3,
          toughness: 3,
          loyalty: null,
          defense: null,
          oracleText: 'As this creature enters, turn all other nontoken creatures face down.',
          abilities: [TURN_DOWN],
        },
      },
      count: 1,
    },
  },
});

const massReturn = singleFace({
  name: RETURN,
  manaCost: ['2', 'W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Return all creature cards from your graveyard to the battlefield.',
  spell: {
    effect: {
      kind: 'moveToZone',
      objects: {
        kind: 'each',
        filter: { zone: 'graveyard', types: ['creature'], controller: 'you' },
      },
      to: 'battlefield',
    },
  },
});

type Builder = ReturnType<typeof scenario>;

function game(
  mine: (b: Builder) => Builder,
  theirs: (b: Builder) => Builder = (b) => b,
  at: Parameters<Builder['at']>[1] = { active: 0, turn: 3 },
): ScenarioGame {
  return theirs(
    mine(
      scenario()
        .define(ward)
        .define(weaver)
        .define(rats)
        .define(markedToken)
        .define(massReturn)
        .seat(0)
        .life(20)
        .library(...FILLER),
    )
      .seat(1)
      .life(20)
      .library(...FILLER),
  )
    .at('precombatMain', at)
    .build();
}

const lands = (b: Builder, name: string, count: number) => b.battlefield(name, { count });
const resolveTop = (g: ScenarioGame): void => {
  g.pass();
  g.pass();
};

describe('the cards are valid and the features are supported', () => {
  test('validateCard accepts the static ability that reads the face-down status and the replacement', () => {
    for (const card of [ward, weaver, markedToken])
      expect(validateCard(card), card.name).toEqual([]);
    expect(isFeatureSupported('replacement:asEntersTurnFaceDown')).toBe(true);
  });

  test('a static ability still cannot read what only an effect resolving can: the source power', () => {
    const bad = singleFace({
      name: 'SYNTHETIC Hidden Ward Bad',
      manaCost: ['G'],
      types: ['enchantment'],
      colors: ['G'],
      colorIdentity: ['G'],
      oracleText: '',
      abilities: [
        {
          kind: 'static',
          static: {
            kind: 'modifyPt',
            subject: {
              kind: 'filter',
              filter: { types: ['creature'], facing: 'down', powerLessThanSource: true },
            },
            power: 0,
            toughness: 1,
          },
        },
      ],
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });

  test('the replacement is refused with a zone, controller or owner in its filter, and a bad filter', () => {
    const make = (filter: object) =>
      singleFace({
        name: 'SYNTHETIC Veil Weaver Bad',
        manaCost: ['3', 'U'],
        types: ['creature'],
        colors: ['U'],
        colorIdentity: ['U'],
        power: 2,
        toughness: 2,
        oracleText: '',
        abilities: [
          {
            kind: 'replacement',
            replacement: { kind: 'asEntersTurnFaceDown', filter },
          } as unknown as Ability,
        ],
      });
    expect(validateCard(make({ types: ['creature'] }))).toEqual([]);
    expect(validateCard(make({ types: ['creature'], controller: 'you' })).length).toBeGreaterThan(
      0,
    );
    expect(validateCard(make({ types: ['creature'], zone: 'graveyard' })).length).toBeGreaterThan(
      0,
    );
  });
});

describe('"Face-down creatures you control get +0/+1." (CR 708.2, 613.4c)', () => {
  test("a face-down creature you control is 2/3; a face-up one and an opponent's face-down one are not changed", () => {
    const g = game(
      (b) =>
        b
          .seat(0)
          .battlefield(WARD)
          .battlefield(MORPH_BEAR, { faceDown: 'morph' })
          .battlefield(BEARS)
          .seat(0),
      (b) => b.seat(1).battlefield(SPIDER, { faceDown: 'morph' }).seat(1),
    );
    g.expect.pt(MORPH_BEAR, 2, 3);
    g.expect.pt(BEARS, 2, 2);
    g.expect.pt(SPIDER, 2, 2);
    g.expect.invariants();
  });

  test('the bonus ends the moment the creature is turned face up, and the damage marked on it then kills it (CR 704.5g)', () => {
    const g = game((b) =>
      lands(
        b.seat(0).battlefield(WARD).battlefield(MORPH_GIVER, { faceDown: 'morph', damage: 2 }),
        'Plains',
        1,
      ).seat(0),
    );
    g.expect.pt(MORPH_GIVER, 2, 3); // 2 damage on a 2/3 face-down creature: it lives
    g.expect.zone(MORPH_GIVER, 'battlefield');
    g.act(0).turnFaceUp(MORPH_GIVER, { pay: true });
    g.expect.zone(MORPH_GIVER, 'graveyard'); // a 1/1 with 2 damage dies at once
    g.expect.invariants();
  });

  test('the bonus is there for a creature that is turned face down by the card that comes later', () => {
    const g = game((b) =>
      lands(b.seat(0).battlefield(WARD).battlefield(BEARS).hand(WEAVER), 'Island', 5).seat(0),
    );
    g.act(0).cast(WEAVER, { pay: true });
    resolveTop(g);
    g.expect.pt(BEARS, 2, 3);
    g.expect.invariants();
  });
});

describe('"~\'s power and toughness are each equal to the number of face-down creatures on the battlefield." (CR 604.3, 613.4a)', () => {
  test('it counts the face-down creatures of every player, and not itself or a face-up creature', () => {
    const g = scenario({ seats: 3 })
      .define(weaver)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .battlefield(WEAVER)
      .battlefield(MORPH_BEAR, { faceDown: 'morph' })
      .battlefield(BEARS)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .battlefield(SPIDER, { faceDown: true })
      .seat(2)
      .life(20)
      .library(...FILLER)
      .battlefield(MORPH_GIVER, { faceDown: 'morph' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.pt(WEAVER, 3, 3);
    g.expect.invariants();
  });

  test('it is 0/0 with none', () => {
    const g = game((b) => b.seat(0).battlefield(WEAVER).battlefield(BEARS).seat(0));
    g.expect.pt(WEAVER, 0, 0);
  });

  test('turning one face up lowers it by one', () => {
    const g = game((b) =>
      lands(
        b
          .seat(0)
          .battlefield(WEAVER)
          .battlefield(MORPH_BEAR, { faceDown: 'morph' })
          .battlefield(MORPH_GIVER, { faceDown: 'morph' }),
        'Forest',
        2,
      ).seat(0),
    );
    g.expect.pt(WEAVER, 2, 2);
    g.act(0).turnFaceUp(MORPH_BEAR, { pay: true });
    g.expect.pt(WEAVER, 1, 1);
    g.expect.invariants();
  });
});

describe('"As this creature enters, turn all other nontoken creatures face down." (CR 614.12, 708.2a)', () => {
  test('every other nontoken creature of every player is a face-down 2/2, and the creature is the number of them', () => {
    const g = scenario({ seats: 3 })
      .define(weaver)
      .define(rats)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .hand(WEAVER)
      .battlefield('Island', { count: 5 })
      .battlefield(MORPH_BEAR)
      .battlefield(BEARS)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .battlefield(SPIDER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .battlefield(MORPH_GIVER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WEAVER, { pay: true });
    g.passAll();
    for (const name of [MORPH_BEAR, BEARS, SPIDER, MORPH_GIVER]) {
      expect(g.object(name).faceDown?.by, name).toBe('morph');
      g.expect.pt(name, 2, 2);
    }
    expect(g.object(WEAVER).faceDown).toBeUndefined();
    g.expect.pt(WEAVER, 4, 4);
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.zone(MORPH_GIVER, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('a token is left alone, a creature already face down is left as it was, and a noncreature is not touched', () => {
    const g = game((b) =>
      lands(
        b
          .seat(0)
          .hand(RATS)
          .hand(WEAVER)
          .battlefield(MORPH_BEAR, { faceDown: 'disguise' })
          .battlefield(BEARS)
          .battlefield('Forest')
          .battlefield('Swamp', { count: 2 }),
        'Island',
        7,
      ).seat(0),
    );
    const label = g.object(MORPH_BEAR).faceDown?.n;
    g.act(0).cast(RATS, { pay: true });
    resolveTop(g);
    g.act(0).cast(WEAVER, { pay: true });
    resolveTop(g);
    expect(g.object('Rat').faceDown).toBeUndefined();
    g.expect.pt('Rat', 1, 1);
    expect(g.object(MORPH_BEAR).faceDown?.by).toBe('disguise'); // CR 708.2b: nothing happens to it
    expect(g.object(MORPH_BEAR).faceDown?.n).toBe(label);
    expect(g.object(BEARS).faceDown?.by).toBe('morph');
    expect(g.object('Forest').faceDown).toBeUndefined();
    g.expect.pt(WEAVER, 2, 2); // the disguised creature and the Bears
    g.expect.invariants();
  });

  test('the creatures face down have no enters ability to trigger, and the moment is one: no creature is on the battlefield face up beside it', () => {
    const g = game((b) =>
      lands(b.seat(0).hand(WEAVER).battlefield(MORPH_GIVER), 'Island', 5).seat(0),
    );
    g.act(0).cast(WEAVER, { pay: true });
    resolveTop(g);
    g.expect.life(0, 20);
    g.expect.derived(MORPH_GIVER, { subtypes: [], colors: [] });
  });

  test('a creature that enters at the same time stays face up (it is not on the battlefield when this one enters)', () => {
    const g = game((b) =>
      lands(
        b.seat(0).hand(RETURN).graveyard(BEARS).graveyard(WEAVER).battlefield(SPIDER),
        'Plains',
        3,
      ).seat(0),
    );
    g.act(0).cast(RETURN, { pay: true });
    resolveTop(g);
    g.expect.zone(WEAVER, 'battlefield');
    g.expect.zone(BEARS, 'battlefield');
    expect(g.object(BEARS).faceDown).toBeUndefined();
    expect(g.object(SPIDER).faceDown?.by).toBe('morph'); // the one that was already there is turned down
    g.expect.invariants();
  });

  test('a creature turned down without a morph cost cannot be turned up; one with a morph cost can, by paying it', () => {
    const g = game((b) =>
      lands(b.seat(0).hand(WEAVER).battlefield(BEARS).battlefield(MORPH_BEAR), 'Island', 5)
        .battlefield('Forest', { count: 2 })
        .seat(0),
    );
    g.act(0).cast(WEAVER, { pay: true });
    resolveTop(g);
    g.expect.illegal(0, { turnFaceUp: BEARS });
    g.expect.legal(0, { turnFaceUp: MORPH_BEAR });
    g.act(0).turnFaceUp(MORPH_BEAR, { pay: true });
    g.expect.pt(MORPH_BEAR, 4, 4);
    g.expect.pt(WEAVER, 1, 1);
    g.expect.invariants();
  });

  test('a token with the ability does the same as it is created', () => {
    const g = game((b) =>
      lands(b.seat(0).hand(MARKED).battlefield(BEARS).battlefield(MORPH_BEAR), 'Island', 2).seat(0),
    );
    g.act(0).cast(MARKED, { pay: true });
    resolveTop(g);
    expect(g.object(BEARS).faceDown?.by).toBe('morph');
    expect(g.object(MORPH_BEAR).faceDown?.by).toBe('morph');
    expect(g.object('Illusion').faceDown).toBeUndefined();
    g.expect.invariants();
  });
});
