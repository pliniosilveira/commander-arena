// "For each player, choose friend or foe. Each friend creates a token that's a copy of a creature they control. Each foe returns a creature they control to its owner's hand." (CR 101.4, 608.2d,
// 111.2, 707.2): the controller of the spell answers for every player, in APNAP order; each friend then picks their own creature and gets the token under their own control; each foe returns one
// of theirs. Two, three and four seats. The card is SYNTHETIC; the real card is played in packages/cards/test/convert-grammar-engine-maestros-g3.test.ts.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const FILLER = Array.from({ length: 12 }, () => 'Plains');

const JUDGMENT = singleFace({
  name: 'SYNTHETIC Judgment',
  manaCost: ['R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'SYNTHETIC: describes what the AST does.',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'eachPlayerChooses',
          players: { kind: 'eachPlayer' },
          options: ['friend', 'foe'],
          controllerChooses: true,
        },
        {
          kind: 'chooseObjects',
          id: 'friend',
          filter: { zone: 'battlefield', types: ['creature'] },
          count: 1,
          exactly: true,
          perChoice: 'friend',
          byChoosingPlayer: true,
        },
        {
          kind: 'createCopies',
          objects: { kind: 'chosen', id: 'friend' },
          eachUnderOriginalController: true,
        },
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
            count: 1,
          },
          player: { kind: 'eachPlayerWhoChose', option: 'foe' },
          to: 'hand',
        },
      ],
    },
  },
});

const bear = (name: string) =>
  singleFace({
    name,
    manaCost: ['1', 'G'],
    types: ['creature'],
    subtypes: ['Bear'],
    colors: ['G'],
    colorIdentity: ['G'],
    power: 2,
    toughness: 2,
    oracleText: 'SYNTHETIC: a vanilla body.',
  });
const B0 = bear('SYNTHETIC Bear Zero');
const B1 = bear('SYNTHETIC Bear One');
const B2 = bear('SYNTHETIC Bear Two');
const B3 = bear('SYNTHETIC Bear Three');
const BEARS = [B0, B1, B2, B3];

function table(seats: 2 | 3 | 4): ScenarioGame {
  let b = scenario({ seats }).define(JUDGMENT);
  for (const card of BEARS) b = b.define(card);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b
      .seat(seat)
      .life(20)
      .hand(...(seat === 0 ? [JUDGMENT.name] : []))
      .battlefield(BEARS[seat]?.name ?? B0.name, ...(seat === 0 ? ['Mountain'] : []))
      .library(...FILLER);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

const count = (g: ScenarioGame, name: string, seat: number) =>
  g.find({ name, zone: 'battlefield', seat }).length;

describe('for each player, choose friend or foe', () => {
  test('the card is valid', () => expect(validateCard(JUDGMENT)).toEqual([]));

  test('controllerChooses is not valid with a secret choice', () => {
    const bad = singleFace({
      name: 'SYNTHETIC Bad',
      manaCost: ['R'],
      types: ['sorcery'],
      colors: ['R'],
      colorIdentity: ['R'],
      oracleText: 'SYNTHETIC: describes what the AST does.',
      spell: {
        effect: {
          kind: 'eachPlayerChooses',
          players: { kind: 'eachPlayer' },
          options: ['a', 'b'],
          controllerChooses: true,
          secret: true,
        },
      },
    });
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });

  test('two seats: the controller answers for both players, the friend gets a token, the foe bounces', () => {
    const g = table(2);
    g.act(0).cast(JUDGMENT.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'vote') throw new Error('no choice');
    expect(d.options).toEqual(['friend', 'foe']);
    expect(d.vote?.forSeat).toBe(0);
    g.act(0).chooseOption('friend');
    g.expect.pending('chooseOption', 0);
    const d2 = g.state.pending;
    if (d2?.kind !== 'chooseOption') throw new Error('no second choice');
    expect(d2.vote?.forSeat).toBe(1);
    g.act(0).chooseOption('foe');
    // CR 101.4: the friend chooses for themselves: seat 0.
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents({ name: B0.name, seat: 0 });
    // the foe returns a creature they control: their only one, so nothing is asked.
    g.expect.zone(B1.name, 'hand', { seat: 1 });
    expect(count(g, B0.name, 0)).toBe(2);
    g.expect.invariants();
  });

  test('four seats: each friend chooses their own creature and controls their own token; foes return one', () => {
    const g = table(4);
    g.act(0).cast(JUDGMENT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('friend'); // for seat 0
    g.act(0).chooseOption('foe'); // for seat 1
    g.act(0).chooseOption('friend'); // for seat 2
    g.act(0).chooseOption('foe'); // for seat 3
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents({ name: B0.name, seat: 0 });
    g.expect.pending('choosePermanent', 2); // each friend chooses their own creature
    g.act(2).choosePermanents({ name: B2.name, seat: 2 });
    expect(count(g, B0.name, 0)).toBe(2);
    expect(count(g, B2.name, 2)).toBe(2);
    expect(count(g, B2.name, 0)).toBe(0);
    g.expect.zone(B1.name, 'hand', { seat: 1 });
    g.expect.zone(B3.name, 'hand', { seat: 3 });
    g.expect.invariants();
  });

  test('the controller may be a foe; each friend chooses their own creature (CR 101.4)', () => {
    const g = table(3);
    g.act(0).cast(JUDGMENT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('foe');
    g.act(0).chooseOption('friend');
    g.act(0).chooseOption('friend');
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents({ name: B1.name, seat: 1 });
    g.expect.pending('choosePermanent', 2);
    g.act(2).choosePermanents({ name: B2.name, seat: 2 });
    g.expect.zone(B0.name, 'hand', { seat: 0 });
    expect(count(g, B1.name, 1)).toBe(2);
    expect(count(g, B2.name, 2)).toBe(2);
    g.expect.invariants();
  });
});
