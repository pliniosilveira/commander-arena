// "{3}{R}: Destroy target artifact. ~ gets +X/+0 until end of turn, where X is that artifact's mana value."
// (CR 608.2c, 202.3, 608.2h): "that artifact" names the target of the sentence before, not the `~` that is the subject
// of the pump, which names no type and so used to fit every "that <type>". SYNTHETIC names; the text is the shape of a real card.
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const ability = (text: string, typeLine = 'Creature — Dragon') => {
  const def = parsed('SYNTHETIC Smelter', typeLine, text, { power: '5', toughness: '5' });
  const face = def.faces[0];
  const found = face?.abilities.find((a) => a.kind === 'activated');
  if (found === undefined) throw new Error('no activated ability');
  return JSON.stringify(found);
};

describe('"that <noncreature type>" after a target of that type', () => {
  test('the mana value is the target’s, read after the destroy', () => {
    const json = ability(
      '{3}{R}: Destroy target artifact. ~ gets +X/+0 until end of turn, where X is that artifact’s mana value.',
    );
    expect(json).toContain('"kind":"destroy"');
    expect(json).toContain('"power":{"kind":"manaValueOf","of":{"kind":"target","id":"t1"}}');
    expect(json).not.toContain('"of":{"kind":"this"}');
  });

  test('also for a land target', () => {
    const json = ability(
      '{2}{R}: Destroy target land. ~ gets +X/+0 until end of turn, where X is that land’s mana value.',
    );
    expect(json).toContain('"of":{"kind":"target","id":"t1"}');
  });
});
