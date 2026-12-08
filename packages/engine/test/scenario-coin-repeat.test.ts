// "If you lose the flip, destroy target creature you control unless you pay {1} and repeat this process." (Crooked Scales): the card is SYNTHETIC
// (src/cards/fixtures/synthetic-coin.ts). Pins: CR 118.12a (pay or the effect happens), CR 608.2c (the process again, the same targets: ruling 2004-10-04),
// CR 705.2 (a new flip each time).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SCALES = 'SYNTHETIC Coin Scales';
const PLAINS = ['Plains', 'Plains', 'Plains'];

describe('the card is valid', () => {
  test(SCALES, () => {
    expect(validateCard(syntheticCard(SCALES))).toEqual([]);
  });

  test('repeat outside a repeatable process is refused', () => {
    const card = syntheticCard(SCALES);
    const face = card.faces[0];
    const ability = face?.abilities[0];
    if (face === undefined || ability?.kind !== 'activated') throw new Error('shape');
    const inner =
      ability.effect.kind === 'repeatable' && ability.effect.effect.kind === 'sequence'
        ? ability.effect.effect
        : null;
    if (inner === null) throw new Error('shape');
    const bad = {
      ...card,
      faces: [{ ...face, abilities: [{ ...ability, effect: inner }] }],
    } as never;
    expect(validateCard(bad).length).toBeGreaterThan(0);
  });
});

function start(seed: number, mountains: number) {
  return scenario()
    .seed(seed)
    .seat(0)
    .life(20)
    .library(...PLAINS)
    .battlefield(SCALES, 'Llanowar Elves', ...Array.from({ length: mountains }, () => 'Mountain'))
    .seat(1)
    .life(20)
    .library(...PLAINS)
    .battlefield('Grizzly Bears')
    .at('precombatMain', { active: 0 })
    .build();
}

function activate(seed: number, mountains: number) {
  const g = start(seed, mountains);
  g.act(0).activate(SCALES, { targets: ['Grizzly Bears', 'Llanowar Elves'], pay: true });
  g.passAll();
  g.act(0).chooseOption('Heads');
  g.passAll();
  return g;
}

describe('pay and repeat', () => {
  test('a won flip destroys the opponent creature and asks for no payment', () => {
    let won = 0;
    let lost = 0;
    for (let seed = 1; seed <= 12; seed += 1) {
      const g = activate(seed, 4);
      if (g.state.pending?.kind === 'confirmOptional') {
        lost += 1;
        g.expect.zone('Grizzly Bears', 'battlefield');
        // Declining: the creature the controller targeted is destroyed.
        g.act(0).decline();
        g.passAll();
        g.expect.zone('Llanowar Elves', 'graveyard');
        g.expect.zone('Grizzly Bears', 'battlefield');
      } else {
        won += 1;
        g.expect.zone('Grizzly Bears', 'graveyard');
        g.expect.zone('Llanowar Elves', 'battlefield');
      }
      g.expect.invariants();
    }
    expect(won).toBeGreaterThan(0);
    expect(lost).toBeGreaterThan(0);
  });

  test('paying flips again with the same targets, until the flip is won or the payment is declined', () => {
    let repeated = 0;
    for (let seed = 1; seed <= 16; seed += 1) {
      const g = activate(seed, 4);
      let rounds = 0;
      while (g.state.pending?.kind === 'confirmOptional' && rounds < 4) {
        g.act(0).accept();
        if ((g.state.pending?.kind as string) === 'payMana') g.act(0).payAuto();
        // Paid: a new call, with no new targets, and nothing destroyed yet.
        const call = g.state.pending;
        expect(call?.kind).toBe('chooseOption');
        g.expect.zone('Llanowar Elves', 'battlefield');
        g.act(0).chooseOption('Heads');
        g.passAll();
        rounds += 1;
        repeated += 1;
      }
      if (g.state.pending?.kind === 'confirmOptional') {
        g.act(0).decline();
        g.passAll();
        g.expect.zone('Llanowar Elves', 'graveyard');
      }
      g.expect.invariants();
    }
    expect(repeated).toBeGreaterThan(0);
  });
});
