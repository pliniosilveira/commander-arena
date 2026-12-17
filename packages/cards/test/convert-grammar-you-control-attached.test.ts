// "You control enchanted creature." (Control Magic, Treachery, Confiscate and the Auras like them; CR 613.1b, 303.4e): the engine's `controlAttached` by the controller of the Aura.
// The engine runs the same node in packages/engine/test/scenario-xx-controller-controls-attached.test.ts. Cards here are SYNTHETIC; the wording is that of reports/families.json.
import { describe, expect, test } from 'vitest';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const CONTROL = { kind: 'static', static: { kind: 'controlAttached', by: 'controller' } } as const;
const aura = (enchants: string, text: string) =>
  readAll(`Enchant ${enchants}\n${text}`, 'enchantment', ['Aura']);

describe('"You control enchanted <type>." (CR 613.1b)', () => {
  test.each(['creature', 'permanent', 'land', 'artifact'])('enchanted %s', (type) => {
    const parsed = aura(type, `You control enchanted ${type}.`);
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toContainEqual(CONTROL);
  });

  test('with the other line of Control Magic', () => {
    const parsed = aura(
      'creature',
      "You control enchanted creature.\nEnchanted creature can't attack.",
    );
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.abilities).toContainEqual(CONTROL);
  });

  test.each([
    'You control enchanted creature',
    'You control enchanted creature and draw a card.',
    'You control enchanted creatures.',
    'You control equipped creature.',
    'You control enchanted legendary creature.',
    'You control enchanted creature you control.',
    'You may control enchanted creature.',
  ])('%s stays unread (SYNTHETIC)', (text) => {
    expect(
      read(`Enchant creature\n${text}`, 'enchantment', ['Aura']).abilities.filter(
        (a) => a.kind === 'static' && a.static.kind === 'controlAttached',
      ),
    ).toEqual([]);
  });

  test('the monarch line is the other value', () => {
    expect(aura('creature', 'The monarch controls enchanted creature.').abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'controlAttached', by: 'monarch' },
    });
  });

  test('it needs the engine feature static:controlAttached', () => {
    expect(
      withoutFeature(
        'static:controlAttached',
        'Enchant creature\nYou control enchanted creature.',
        'enchantment',
        ['Aura'],
      ),
    ).toBeDefined();
  });
});

test('the line is not a spell or a creature ability', () => {
  dropped('You control enchanted creature.', 'creature');
});
