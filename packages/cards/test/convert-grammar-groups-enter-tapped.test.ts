// "Artifacts and creatures your opponents control enter tapped." and its kin (Blind Obedience, Frozen Aether, Loxodon Gatekeeper, Thalia, Heretic Cathar, Root Maze; CR 614.1c, 614.12): a
// replacement effect of the permanent for each permanent of a union of types. SYNTHETIC cards; the Oracle wording is that of reports/families.json. Played through applyAction.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { ImportedCard } from '../src/index';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const parse = (name: string, text: string): ImportedCard =>
  parseOnly(
    syntheticCard({
      name,
      typeLine: 'Enchantment',
      oracleText: text,
      manaCost: '{2}{W}',
      colors: ['W'],
    }),
  );

const supported = (imported: ImportedCard): CardDefinition => {
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
};

const OPPONENTS = supported(
  parse('SYNTHETIC Chill Rule', 'Artifacts and creatures your opponents control enter tapped.'),
);
const EVERYONE = supported(parse('SYNTHETIC Root Rule', 'Artifacts and lands enter tapped.'));
const THREE = supported(
  parse(
    'SYNTHETIC Wide Rule',
    'Artifacts, creatures, and lands your opponents control enter tapped.',
  ),
);
const NONBASIC = supported(
  parse(
    'SYNTHETIC Thalian Rule',
    'Creatures and nonbasic lands your opponents control enter tapped.',
  ),
);

describe('the grammar reads the text', () => {
  test('the replacement has a union of the types, with the controller on the group', () => {
    expect(JSON.stringify(OPPONENTS.faces[0])).toContain(
      '"what":{"controller":"opponent","anyOf":[{"types":["artifact"]},{"types":["creature"]}]}',
    );
    expect(JSON.stringify(EVERYONE.faces[0])).toContain(
      '"what":{"anyOf":[{"types":["artifact"]},{"types":["land"]}]}',
    );
    expect(JSON.stringify(NONBASIC.faces[0])).toContain('"notSupertypes":["basic"]');
  });

  test.each([
    'Artifacts and creatures you control enter tapped.',
    'Artifacts or creatures your opponents control enter tapped.',
    'Artifacts and Goblins your opponents control enter tapped.',
    'Artifacts and creatures your opponents control enter tapped unless you control a Forest.',
    'Other artifacts and creatures your opponents control enter tapped.',
  ])('%s stays unread', (text) => {
    dropped(text, 'enchantment');
  });
});

function play(rule: CardDefinition) {
  const g = scenario()
    .define(rule)
    .seat(0)
    .battlefield(rule.name)
    .library('Island', { count: 6 })
    .seat(1)
    .hand('Grizzly Bears', 'Island', 'Sol Ring')
    .battlefield('Forest', 'Forest', 'Island', 'Island')
    .library('Island', { count: 6 })
    .at('precombatMain', { active: 1 })
    .build();
  g.act(1).playLand('Island');
  g.act(1).cast('Grizzly Bears', { pay: true });
  g.passAll();
  g.act(1).cast('Sol Ring', { pay: true });
  g.passAll();
  return g;
}

/** Seat 1 plays an Island and nothing else; how many Islands of theirs are tapped. */
function tappedAfterLand(rule: CardDefinition): number {
  const g = scenario()
    .define(rule)
    .seat(0)
    .battlefield(rule.name)
    .library('Island', { count: 6 })
    .seat(1)
    .hand('Island')
    .library('Island', { count: 6 })
    .at('precombatMain', { active: 1 })
    .build();
  g.act(1).playLand('Island');
  return g.find({ name: 'Island', zone: 'battlefield' }).filter((o) => o.tapped).length;
}

describe('the replacement in play', () => {
  test('the opponent creature and artifact enter tapped, their land does not', () => {
    const g = play(OPPONENTS);
    g.expect.tapped('Grizzly Bears', true);
    g.expect.tapped('Sol Ring', true);
    expect(tappedAfterLand(OPPONENTS)).toBe(0);
    g.expect.invariants();
  });

  test('with no controller named, the lands enter tapped too, and a creature does not', () => {
    const g = play(EVERYONE);
    g.expect.tapped('Grizzly Bears', false);
    g.expect.tapped('Sol Ring', true);
    expect(tappedAfterLand(EVERYONE)).toBe(1);
  });

  test('three types: the creature and the artifact enter tapped', () => {
    const g = play(THREE);
    g.expect.tapped('Grizzly Bears', true);
    g.expect.tapped('Sol Ring', true);
  });

  test('its own controller is not affected', () => {
    const g = scenario()
      .define(OPPONENTS)
      .seat(0)
      .hand('Grizzly Bears')
      .battlefield(OPPONENTS.name, 'Forest', 'Forest')
      .library('Island', { count: 6 })
      .seat(1)
      .library('Island', { count: 6 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.tapped('Grizzly Bears', false);
  });
});
