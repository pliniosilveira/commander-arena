// "When ~ enters, sacrifice it unless you pay {1}" (Gateway Plaza; CR 118.12a, 701.21a, 603.2, 400.7): the permanent itself is sacrificed by its controller unless they pay. The card
// goes through the grammar (a card named SYNTHETIC with the wordings of the real card) and is played through applyAction, so the nodes the parser writes are what the engine runs.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const PLAZA = parsed(
  'SYNTHETIC Parsed Plaza',
  'Land — Gate',
  'This land enters tapped.\nWhen this land enters, sacrifice it unless you pay {1}.\n{T}: Add one mana of any color.',
);

describe('the line reads as the engine node', () => {
  test('"sacrifice it unless you pay" as the first instruction of an enters trigger is a sacrifice of the permanent itself', () => {
    expect(PLAZA.faces[0]?.abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        effect: {
          kind: 'unlessPays',
          player: { kind: 'you' },
          cost: [{ kind: 'mana', symbols: ['1'] }],
          effect: { kind: 'sacrifice', objects: { kind: 'this' } },
        },
      }),
    );
  });

  test('near misses are not read: another trigger, after another instruction, "that token", another payer', () => {
    const lines = [
      'Whenever you gain life, sacrifice it unless you pay {1}.',
      'When ~ enters, draw a card. Sacrifice it unless you pay {1}.',
      'When ~ enters, sacrifice that token unless you pay {1}.',
      'When ~ enters, sacrifice it unless that player pays {1}.',
      'When ~ enters, sacrifice it unless you pay {X}.',
      'When ~ dies, sacrifice it unless you pay {1}.',
    ];
    for (const text of lines) {
      expect(read(text, 'creature').unparsed.length, text).toBeGreaterThan(0);
    }
  });
});

describe('the card, played', () => {
  const build = (seats: 2 | 3, lands: number) => {
    let b = scenario({ seats })
      .define(PLAZA)
      .seat(0)
      .hand(PLAZA.name)
      .battlefield(...Array.from({ length: lands }, () => 'Forest'));
    for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2);
    return b.at('precombatMain').build();
  };
  const onBattlefield = (g: ReturnType<typeof build>) =>
    g.find({ name: PLAZA.name, zone: 'battlefield', seat: 0 });

  test('it enters tapped; the controller pays {1} and it stays', () => {
    const g = build(2, 1);
    g.act(0).playLand(PLAZA.name);
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    expect(onBattlefield(g)).toHaveLength(1);
    expect(onBattlefield(g)[0]?.tapped).toBe(true);
    g.expect.invariants();
  });

  test('the controller declines: it is sacrificed', () => {
    const g = build(2, 1);
    g.act(0).playLand(PLAZA.name);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(onBattlefield(g)).toHaveLength(0);
    g.expect.zone(PLAZA.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the controller cannot pay (no other mana): it is sacrificed without a question', () => {
    const g = build(2, 0);
    g.act(0).playLand(PLAZA.name);
    g.passAll();
    expect(onBattlefield(g)).toHaveLength(0);
    g.expect.zone(PLAZA.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('at a table of three the controller alone is asked, and the others lose nothing', () => {
    const g = build(3, 1);
    g.act(0).playLand(PLAZA.name);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(onBattlefield(g)).toHaveLength(0);
    g.expect.invariants();
  });
});
