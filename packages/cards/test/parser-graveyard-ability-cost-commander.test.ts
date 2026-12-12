// Convergence of Dominion: "As long as you control your commander, activated abilities of cards in your graveyard cost {2} less to activate. This effect can't reduce the mana in that
// ability's activation cost to less than one mana." The engine's abilityCostReduction ofObjects with minTotal 1 and the condition controlCommander (CR 601.2f, 611.3a); run in
// packages/engine/test/scenario-xx-graveyard-ability-cost-commander.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  "As long as you control your commander, activated abilities of cards in your graveyard cost {2} less to activate. This effect can't reduce the mana in that ability's activation cost to less than one mana.";

describe('activated abilities of cards in your graveyard cost less while you control your commander', () => {
  test('lowers to the reduction with the floor and the condition', () => {
    const json = JSON.stringify(readAll(TEXT, 'artifact', []).abilities);
    expect(json).toContain('"abilityCostReduction"');
    expect(json).toContain('"minTotal":1');
    expect(json).toContain('"controlCommander"');
  });

  test('a different floor is dropped, never half read (SYNTHETIC)', () => {
    const text = TEXT.replace('less than one mana', 'less than two mana');
    expect(dropped(text, 'artifact', []).text).toContain('activated abilities of cards');
  });

  test('without the floor sentence the line is not this one (SYNTHETIC)', () => {
    const text = TEXT.split(' This effect')[0] as string;
    expect(dropped(text, 'artifact', []).text).toContain('activated abilities of cards');
  });
});
