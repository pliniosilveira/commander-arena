// "Whenever ~ or equipped creature attacks, you get {E}, then it gets +X/+X until end of turn, where X is the amount of {E} you have." (Creative Energy deck, issue 114: the
// trigger of Razorfield Ripper). One ability with two subjects (CR 603.2c), written as two engine abilities: "this attacks" and "the creature this is attached to attacks"; "it"
// is the attacking creature (the trigger subject). X is the energy the controller has as the ability resolves, after the {E} it gives (CR 107.14, 122.1, 608.2c; the ruling:
// "the value of X is calculated only once"). Cards are SYNTHETIC, written here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition, Effect } from '../src/index';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RIPPER = 'SYNTHETIC Energy Rhino';
const BLADE = 'SYNTHETIC Energy Blade';
const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const body: Effect = {
  kind: 'sequence',
  effects: [
    { kind: 'gainEnergy', player: { kind: 'you' }, amount: 1 },
    {
      kind: 'modifyPt',
      objects: { kind: 'triggerSubject' },
      power: { kind: 'energyCounters' },
      toughness: { kind: 'energyCounters' },
      duration: 'untilEndOfTurn',
    },
  ],
};
const abilities: Ability[] = [
  { kind: 'triggered', trigger: { kind: 'attacks', what: { kind: 'this' } }, effect: body },
  { kind: 'triggered', trigger: { kind: 'attacks', what: { kind: 'attached' } }, effect: body },
];

const RIPPER_CARD: CardDefinition = singleFace({
  name: RIPPER,
  manaCost: ['2', 'W'],
  types: ['artifact', 'creature'],
  subtypes: ['Equipment', 'Rhino'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 3,
  toughness: 3,
  oracleText: 'SYNTHETIC',
  abilities,
});

// The same abilities on an Equipment that is not a creature (the Ripper attached by reconfigure is not a creature, CR 702.151b).
const BLADE_CARD: CardDefinition = singleFace({
  name: BLADE,
  manaCost: ['2'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  abilities,
});

describe('the cards validate', () => {
  test('the energy amount is an amount of an effect', () => {
    expect(validateCard(RIPPER_CARD)).toEqual([]);
    expect(validateCard(BLADE_CARD)).toEqual([]);
  });
});

const board = (seats: 3 | 4, energy: number, battlefield: readonly string[]) => {
  let b = scenario({ seats })
    .define(RIPPER_CARD)
    .define(BLADE_CARD)
    .seat(0)
    .energy(energy)
    .library(...LIBRARY);
  for (const card of battlefield) {
    b = card === BLADE ? b.battlefield(BLADE, { attachedTo: BEARS }) : b.battlefield(card);
  }
  b = b
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY);
  if (seats === 4) b = b.seat(3).library(...LIBRARY);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  return g;
};

describe('"you get {E}, then it gets +X/+X ..., where X is the amount of {E} you have"', () => {
  test.each([3, 4] as const)(
    '%i seats: the creature attacks; one energy, then +X/+X with X the energy after it',
    (seats) => {
      const g = board(seats, 2, [RIPPER]);
      g.act(0).attack(RIPPER, { player: seats === 4 ? 3 : 2 });
      g.passAll();
      g.expect.energy(0, 3);
      g.expect.pt(RIPPER, 6, 6);
      g.advanceTo('end');
      g.expect.life(seats === 4 ? 3 : 2, 34);
    },
  );

  test('the equipped creature attacks: "it" is that creature, not the Equipment', () => {
    const g = board(4, 0, [BEARS, BLADE]);
    g.act(0).attack(BEARS, { player: 1 });
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.pt(BEARS, 3, 3);
  });

  test('X is fixed as the ability resolves: energy gained later does not change it', () => {
    const g = board(3, 0, [RIPPER, BEARS, BLADE]);
    g.act(0).declareAttackers([
      { attacker: RIPPER, target: { player: 1 } },
      { attacker: BEARS, target: { player: 2 } },
    ]);
    // Two triggers: the Ripper's goes on the stack last and resolves first, seeing 1 energy; the Blade's then sees 2. The Ripper keeps +1/+1 (the ruling).
    g.act(0).orderTriggers(BLADE, RIPPER);
    g.passAll();
    g.expect.energy(0, 2);
    g.expect.pt(BEARS, 4, 4);
    g.expect.pt(RIPPER, 4, 4);
  });
});
