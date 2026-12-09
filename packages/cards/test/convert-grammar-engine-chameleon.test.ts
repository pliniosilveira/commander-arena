// Chameleon, Master of Disguise (Doom Prevails deck): "You may have ~ enter as a copy of a creature you control, except his name is ~.", the real card read by the grammar alone and
// played through the engine, in two, three and four seat games.
// Pins: CR 614.12 (a replacement effect as the permanent enters: it enters as the copy), CR 707.2 (the copiable values of the original, no counters), CR 707.9a (the copy has the name the
// exception gives, here its own), CR 603.6a (the enters abilities of the copy trigger), CR 109.5 ("you control": only its controller's creatures are offered).
// The card text is copied from the deck's issue (Scryfall Oracle text), so the test does not depend on the golden corpus.
import { getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const imported = importCard(
  fromGoldenCard({
    oracleId: null,
    name: 'Chameleon, Master of Disguise',
    layout: 'normal',
    colorIdentity: ['U'],
    edhrecRank: null,
    faces: [
      {
        name: 'Chameleon, Master of Disguise',
        manaCost: '{3}{U}',
        typeLine: 'Legendary Creature — Human Shapeshifter Villain',
        oracleText:
          'You may have Chameleon enter as a copy of a creature you control, except his name is Chameleon, Master of Disguise.\nMayhem {2}{U} (You may cast this card from your graveyard for {2}{U} if you discarded it this turn. Timing rules still apply.)',
        power: '2',
        toughness: '3',
        loyalty: null,
        defense: null,
        colors: ['U'],
      },
    ],
    source: 'deck-support workflow (Scryfall API), issue #83',
  } as unknown as GoldenCard),
  undefined,
  NO_OVERRIDES,
);
const NAME = imported.definition.name;
const ANGEL = 'Serra Angel';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

test('the real card is supported: nothing is left unread', () => {
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  expect(imported.support.unparsed).toEqual([]);
});

test('the replacement enters it as a copy of a creature its controller controls, keeping its name', () => {
  expect(imported.definition.faces[0]?.abilities).toContainEqual(
    expect.objectContaining({
      kind: 'replacement',
      replacement: expect.objectContaining({
        kind: 'entersAsCopy',
        keepName: true,
        optional: true,
      }),
    }),
  );
});

function build(seats: 2 | 3 | 4): ScenarioGame {
  let b = scenario({ seats })
    .define(imported.definition)
    .seat(0)
    .library(...LIBRARY)
    .hand(NAME)
    .battlefield(ANGEL)
    .battlefield('Island', 'Island', 'Island', 'Island');
  for (let s = 1; s < seats; s++) {
    b = b
      .seat(s as 1 | 2 | 3)
      .library(...LIBRARY)
      .battlefield(BEARS);
  }
  return b.at('precombatMain', { active: 0, turn: seats + 1 }).build();
}

const named = (g: ScenarioGame, name: string) =>
  getView(g.state, 0).battlefield.filter((o) => o.name === name && o.controller === 0);

describe.each([2, 3, 4] as const)('played through the engine with %i seats', (seats) => {
  test('it enters as a copy of the creature chosen, with the name Chameleon, Master of Disguise', () => {
    const g = build(seats);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(ANGEL);
    const [copy] = named(g, NAME);
    expect(copy).toBeDefined();
    expect(copy?.power).toBe(4);
    expect(copy?.toughness).toBe(4);
    g.expect.derived(NAME, { keywords: ['flying', 'vigilance'], subtypes: ['Angel'] });
    expect(named(g, ANGEL)).toHaveLength(1);
  });

  test('only creatures it controls may be copied: the creatures of the opponents are not offered', () => {
    const g = build(seats);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error('no choice');
    const offered = d.legal.map((id) => g.state.objects[id]?.controller);
    expect(offered).not.toHaveLength(0);
    expect(offered.every((c) => c === 0)).toBe(true);
  });

  test('declining the copy enters it as itself, a 2/3', () => {
    const g = build(seats);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    const [self] = named(g, NAME);
    expect(self?.power).toBe(2);
    expect(self?.toughness).toBe(3);
  });
});
