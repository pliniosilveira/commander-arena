// Blame Game deck, counting group: a life total below half the starting life total, read from the wording of Anya, Merciless Angel (CR 119.1, 103.4, 903.7, 611.3a, 613.4c, 102.2). The card
// name starts with "SYNTHETIC"; the Oracle text is the real wording of the abilities.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 20 }, () => 'Island');
const NAME = 'SYNTHETIC Parsed Angel';

const angel = parsed(
  NAME,
  'Legendary Creature — Angel',
  'Flying\n~ gets +3/+3 for each opponent whose life total is less than half their starting life total.\nAs long as an opponent’s life total is less than half their starting life total, ~ has indestructible.',
  { manaCost: '{3}{R}{W}', power: '4', toughness: '4', colors: ['R', 'W'] },
);

describe('the lowering', () => {
  test('the bonus counts the opponents below half the starting life total, three for each', () => {
    expect(angel.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'this' },
        power: { kind: 'opponentsBelowHalfStartingLife', factor: 3 },
        toughness: { kind: 'opponentsBelowHalfStartingLife', factor: 3 },
      },
    });
  });

  test('"as long as an opponent\'s life total is less than half their starting life total" is a condition of the static ability', () => {
    expect(JSON.stringify(angel.faces[0]?.abilities)).toContain(
      '"condition":{"kind":"lifeBelowHalfStarting","player":"opponent"}',
    );
  });
});

describe('the engine runs it', () => {
  const build = (lives: readonly [number, number, number, number], hand: string[] = []) =>
    scenario({ seats: 4 })
      .define(angel)
      .seat(0)
      .life(lives[0])
      .library(...LIBRARY)
      .hand(...hand)
      .battlefield(NAME, 'Swamp', 'Swamp')
      .seat(1)
      .life(lives[1])
      .library(...LIBRARY)
      .seat(2)
      .life(lives[2])
      .library(...LIBRARY)
      .seat(3)
      .life(lives[3])
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('no opponent below half: 4/4 without indestructible', () => {
    const g = build([40, 40, 40, 40]);
    g.expect.pt(NAME, 4, 4);
    g.expect.derived(NAME, { keywords: ['flying'] });
  });

  test('exactly half of 40 is not less than half', () => {
    const g = build([40, 20, 40, 40]);
    g.expect.pt(NAME, 4, 4);
  });

  test('one opponent at 19: +3/+3 and indestructible', () => {
    const g = build([40, 40, 19, 40]);
    g.expect.pt(NAME, 7, 7);
    g.expect.derived(NAME, { keywords: ['flying', 'indestructible'] });
  });

  test('three opponents below half: +9/+9', () => {
    const g = build([40, 1, 19, 10]);
    g.expect.pt(NAME, 13, 13);
  });

  test('the life total of the controller does not count', () => {
    const g = build([5, 40, 40, 40]);
    g.expect.pt(NAME, 4, 4);
    g.expect.derived(NAME, { keywords: ['flying'] });
  });

  test('it follows the life total at once: an opponent dropping below half makes it bigger', () => {
    const g = build([40, 22, 40, 40], ['SYNTHETIC Drain Four']);
    g.expect.pt(NAME, 4, 4);
    g.act(0).cast('SYNTHETIC Drain Four', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 18);
    g.expect.pt(NAME, 7, 7);
    g.expect.derived(NAME, { keywords: ['flying', 'indestructible'] });
  });
});
