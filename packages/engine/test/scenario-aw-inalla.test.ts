// Inalla, Archmage Ritualist. Pins: CR 113.6b (an ability that states the zones it works in: the command zone and the battlefield), CR 603.4 (the intervening "if" is read
// as the event happens and again as the ability resolves), CR 400.7 (a commander that changed zones is a new object), CR 707.2 (the copy takes the copiable values) and
// CR 602.2b (tapping five untapped Wizards as a cost, a creature that just came under your control included). The cards are SYNTHETIC, with the abilities the parser reads
// from the real text.
import { describe, expect, test } from 'vitest';
import { getLegalActions, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const INALLA = 'SYNTHETIC Ritualist';
const ADEPT = 'SYNTHETIC Wizard Adept';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

const inalla = singleFaceCard({
  name: INALLA,
  manaCost: ['2', 'U', 'B', 'R'],
  supertypes: ['legendary'],
  types: ['creature'],
  subtypes: ['Human', 'Wizard'],
  colors: ['U', 'B', 'R'],
  colorIdentity: ['U', 'B', 'R'],
  power: 4,
  toughness: 5,
  oracleText:
    'Eminence — Whenever another nontoken Wizard you control enters, if this is in the command zone or on the battlefield, you may pay {1}. If you do, create a token that is a copy of that Wizard. The token gains haste. Exile it at the beginning of the next end step.\nTap five untapped Wizards you control: Target player loses 7 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { subtypes: ['Wizard'], token: false, other: true, controller: 'you' },
      },
      interveningIf: { kind: 'thisInCommandOrBattlefield' },
      alsoFunctionsInCommandZone: true,
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'mana', symbols: ['1'] }],
        effect: {
          kind: 'sequence',
          effects: [
            {
              kind: 'createToken',
              token: { kind: 'copyOf', object: { kind: 'triggerSubject' } },
              count: 1,
            },
            {
              kind: 'grantKeyword',
              objects: { kind: 'moved' },
              keyword: { kind: 'haste' },
              duration: 'permanent',
            },
            {
              kind: 'delayedTrigger',
              at: { step: 'endStep', whose: 'each' },
              effect: { kind: 'exile', objects: { kind: 'moved' } },
            },
          ],
        },
      },
    },
    {
      kind: 'activated',
      cost: [
        { kind: 'tapPermanents', filter: { subtypes: ['Wizard'], controller: 'you' }, count: 5 },
      ],
      targets: [{ id: 't1', what: { kind: 'player', filter: 'any' } }],
      effect: { kind: 'loseLife', player: { kind: 'target', id: 't1' }, amount: 7 },
    },
  ],
});

const adept = singleFaceCard({
  name: ADEPT,
  manaCost: ['U'],
  types: ['creature'],
  subtypes: ['Wizard'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 1,
  oracleText: '',
});

function game(where: 'command' | 'battlefield', options: { readonly damage?: number } = {}) {
  let b = scenario({ seats: 3 })
    .define(inalla)
    .define(adept)
    .seat(0)
    .library(...LIBRARY)
    .hand(ADEPT)
    .hand(BOLT)
    .battlefield('Island', 'Mountain', 'Mountain');
  b = where === 'command' ? b.commander(INALLA) : b.battlefield(INALLA, options);
  return b
    .seat(1)
    .library(...LIBRARY)
    .hand(ADEPT)
    .battlefield('Island')
    .seat(2)
    .library(...LIBRARY)
    .build();
}

/** Casts the Adept and resolves it: the enters trigger is on the stack. */
function adeptEnters(g: ScenarioGame): void {
  g.act(0).cast(ADEPT, { pay: true });
  g.act(0).pass();
  g.act(1).pass();
  g.act(2).pass();
}

const tokens = (g: ScenarioGame) =>
  Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.card === null);

describe('Eminence: a Wizard you control enters', () => {
  test('the card is valid', () => {
    expect(validateCard(inalla)).toEqual([]);
  });

  test.each(['command', 'battlefield'] as const)(
    'from the %s: pay {1} for a hasty token copy, exiled at the next end step',
    (where) => {
      const g = game(where);
      adeptEnters(g);
      g.passAll();
      g.act(0).accept();
      g.act(0).payAuto();
      g.passAll();
      expect(tokens(g)).toHaveLength(1);
      g.advanceTo('end');
      g.passAll();
      expect(tokens(g)).toHaveLength(0);
    },
  );

  test('declining makes nothing', () => {
    const g = game('command');
    adeptEnters(g);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(tokens(g)).toHaveLength(0);
  });

  test("an opponent's Wizard does not trigger it", () => {
    const g = scenario({ seats: 3 })
      .define(inalla)
      .define(adept)
      .seat(0)
      .library(...LIBRARY)
      .commander(INALLA)
      .seat(1)
      .library(...LIBRARY)
      .hand(ADEPT)
      .battlefield('Island')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(ADEPT, { pay: true });
    g.passAll();
    expect(g.state.stack).toEqual([]);
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('a Wizard that left before the ability resolved is copied as it last was (ruling)', () => {
    const g = game('command');
    adeptEnters(g);
    g.act(0).cast(BOLT, { targets: [{ name: ADEPT, seat: 0, zone: 'battlefield' }], pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.expect.zone(ADEPT, 'graveyard', { seat: 0 });
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    expect(tokens(g)).toHaveLength(1);
  });

  test('Inalla that left the battlefield before it resolves: nothing (CR 603.4, 400.7)', () => {
    const g = game('battlefield', { damage: 2 });
    adeptEnters(g);
    g.act(0).cast(BOLT, { targets: [INALLA], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(tokens(g)).toHaveLength(0);
  });
});

describe('only the eminence ability works from the command zone (CR 113.6b)', () => {
  test('another triggered ability of the same card does not', () => {
    const extra = 'SYNTHETIC Two-Ability Ritualist';
    const face = inalla.faces[0];
    if (face === undefined) throw new Error('no face');
    const card = {
      ...inalla,
      name: extra,
      faces: [
        {
          ...face,
          name: extra,
          abilities: [
            ...face.abilities,
            {
              kind: 'triggered' as const,
              trigger: {
                kind: 'entersBattlefield' as const,
                what: { types: ['creature' as const], controller: 'you' as const },
              },
              effect: { kind: 'gainLife' as const, player: { kind: 'you' as const }, amount: 1 },
            },
          ],
        },
      ],
    };
    const g = scenario()
      .define(card)
      .define(adept)
      .seat(0)
      .library(...LIBRARY)
      .hand(ADEPT)
      .commander(extra)
      .battlefield('Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(ADEPT, { pay: true });
    g.passAll();
    // only the eminence question is asked: the life gain trigger is not there to be ordered with it
    g.act(0).decline();
    g.passAll();
    g.expect.life(0, 40);
  });
});

describe('tap five untapped Wizards you control: target player loses 7 life', () => {
  function wizards(count: number) {
    let b = scenario({ seats: 3 })
      .define(inalla)
      .define(adept)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(INALLA);
    for (let i = 1; i < count; i += 1) b = b.battlefield(ADEPT, { fresh: true });
    return b
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .build();
  }

  test('five Wizards, one of them Inalla and the others new: a player of my choice loses 7', () => {
    const g = wizards(5);
    g.act(0).activate(INALLA, { targets: [{ player: 2 }] });
    g.passAll();
    g.expect.life(2, 33);
    g.expect.life(1, 40);
  });

  test('with four the ability is not offered', () => {
    const g = wizards(4);
    expect(getLegalActions(g.state, 0).some((a) => a.kind === 'activateAbility')).toBe(false);
  });
});
