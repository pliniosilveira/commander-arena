// Next of Kin (Riveteer Rampage deck): "you may put a creature card you own with lesser mana value from your hand or from the command zone onto the battlefield" and the wording it
// is read with. The first line is the real Oracle text of the acceptance card; the others are SYNTHETIC variants and the near misses the grammar must not read. The engine runs what is
// lowered in convert-grammar-engine-next-of-kin.test.ts.
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { readAll, read as readFace, withoutFeature } from './parser-p5-helpers';

const PUT =
  'you may put a creature card you own with lesser mana value from your hand or from the command zone onto the battlefield';
const LINE = `When enchanted creature dies, ${PUT}. If you do, return this card to the battlefield attached to that creature at the beginning of the next end step.`;

const readAura = (text: string) => readAll(text, 'enchantment', ['Aura']);

describe('"put a creature card you own with lesser mana value from your hand or from the command zone onto the battlefield" (CR 202.3, 108.3, 903.8, 603.10a)', () => {
  test('the real line: a may, a choice among the hand and the command zone below the mana value of the creature that died', () => {
    const { abilities, unparsed } = readAura(`Enchant creature\n${LINE}`);
    expect(unparsed).toEqual([]);
    expect(abilities).toHaveLength(2);
    expect(JSON.stringify(abilities[1])).toContain('"alsoCommand":true');
    expect(JSON.stringify(abilities[1])).toContain('"manaValueBelow"');
  });

  test('the near misses are not read (never half read)', () => {
    for (const line of [
      // Another place, another word, another trigger: the engine does not run them, so the whole ability is dropped.
      `When enchanted creature dies, you may put a creature card you own with lesser mana value from your hand or the command zone onto the battlefield.`,
      `When enchanted creature dies, you may put a creature card you own with lesser mana value from your library or from the command zone onto the battlefield.`,
      `When enchanted creature dies, you may put a creature card you own with lesser mana value from your graveyard or from the command zone onto the battlefield.`,
      `When enchanted creature enters, ${PUT}.`,
      `Whenever you attack, ${PUT}.`,
    ]) {
      const parsed = readFace(line, 'enchantment');
      expect(parsed.abilities, line).toEqual([]);
      expect(parsed.unparsed, line).toHaveLength(1);
    }
  });

  test('the line names the features the engine lacks (D-068)', () => {
    const missing = withoutFeature('ability:chooseHandOrCommand', LINE, 'enchantment', ['Aura']);
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('ability:chooseHandOrCommand');
    expect(DECLARED_NEEDS).toContain('ability:chooseHandOrCommand');
  });
});
