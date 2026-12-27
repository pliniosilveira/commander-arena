// "Reveal any number of black cards in your hand. Target creature gets -X/-X until end of turn, where X is the number of cards revealed this way." (Scent of Nightshade, Scent of Ivy,
// Nightshade Seer; CR 701.20a, 107.3c, 608.2c): the cards the controller names as the instruction runs are what X counts. The cards here are SYNTHETIC copies of the real wordings.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const SCENT = parsed(
  'SYNTHETIC Scent',
  'Instant',
  'Reveal any number of black cards in your hand. Target creature gets -X/-X until end of turn, where X is the number of cards revealed this way.',
  { manaCost: '{B}', colors: ['B'] },
);
const GREEN_SCENT = parsed(
  'SYNTHETIC Green Scent',
  'Instant',
  'Reveal any number of green cards in your hand. Target creature gets +X/+X until end of turn, where X is the number of cards revealed this way.',
  { manaCost: '{G}', colors: ['G'] },
);
const SEER = parsed(
  'SYNTHETIC Seer',
  'Creature — Human Wizard',
  '{2}{B}, {T}: Reveal any number of black cards in your hand. Target creature gets -X/-X until end of turn, where X is the number of cards revealed this way.',
  { manaCost: '{1}{B}', power: '1', toughness: '1', colors: ['B'] },
);
const black = (name: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', '', {
    manaCost: '{B}',
    power: '1',
    toughness: '1',
    colors: ['B'],
  });
const BLACK = [black('Black A'), black('Black B'), black('Black C')];
const BIG = parsed('SYNTHETIC Big Bear', 'Creature — Bear', '', {
  manaCost: '{2}{G}',
  power: '3',
  toughness: '3',
  colors: ['G'],
});

describe('the cards', () => {
  test('are valid and read X as the cards the reveal named', () => {
    for (const card of [SCENT, GREEN_SCENT, SEER]) expect(validateCard(card)).toEqual([]);
    expect(JSON.stringify(SCENT)).toContain('"movedCount"');
    expect(JSON.stringify(GREEN_SCENT)).toContain('"movedCount"');
    expect(JSON.stringify(SEER)).toContain('"movedCount"');
  });
});

describe('the instant', () => {
  const table = (...hand: readonly string[]): ScenarioGame => {
    let s = scenario().define(SCENT).define(BIG);
    for (const c of BLACK) s = s.define(c);
    const g = s
      .seat(0)
      .hand(SCENT.name, ...hand)
      .battlefield('Swamp', { count: 2 })
      .seat(1)
      .battlefield(BIG.name, { label: 'victim' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(SCENT.name, { pay: true, targets: ['victim'] });
    g.passAll();
    return g;
  };

  test('three cards revealed: X is 3 and the 3/3 dies; the cards stay in the hand', () => {
    const g = table(...BLACK.map((c) => c.name));
    g.act(0).chooseCards(...BLACK.map((c) => c.name));
    g.expect.zone(BIG.name, 'graveyard', { seat: 1 });
    for (const c of BLACK) g.expect.zone(c.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('two cards revealed: X is 2 and the 3/3 becomes a 1/1 until end of turn', () => {
    const g = table(...BLACK.map((c) => c.name));
    g.act(0).chooseCards(BLACK[0]?.name ?? '', BLACK[1]?.name ?? '');
    g.expect.pt('victim', 1, 1);
    g.expect.invariants();
  });

  test('revealing none is X = 0: the creature is unchanged', () => {
    const g = table(...BLACK.map((c) => c.name));
    g.act(0).chooseCards();
    g.expect.pt('victim', 3, 3);
    g.expect.invariants();
  });
});
