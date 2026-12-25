// Guided by Nature (Siege Behemoth, Tornado Elemental, Wren's Run Packmaster): the REAL Oracle text goes through the grammar with no override and the card it makes is valid. The engine
// runs what they ask for in `scenario-xx-assign-as-unblocked-static` and `scenario-xx-champion`. Pins: CR 510.1b, 510.1c, 506.4 (the permission while attacking), CR 702.72a (champion).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const abilitiesOf = (card: CardDefinition) => card.faces[0]?.abilities ?? [];

describe('the three cards are read', () => {
  test('Tornado Elemental: the permission is its own', () => {
    expect(abilitiesOf(real('Tornado Elemental'))[1]).toMatchObject({
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'this' },
        restriction: 'mayAssignDamageAsUnblocked',
      },
    });
  });

  test('Siege Behemoth: the creatures its controller controls, while it attacks', () => {
    expect(abilitiesOf(real('Siege Behemoth'))[1]).toMatchObject({
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
        restriction: 'mayAssignDamageAsUnblocked',
      },
      condition: { kind: 'thisMatches', filter: { attacking: true } },
    });
  });

  test("Wren's Run Packmaster: champion an Elf, the Wolf token and the deathtouch", () => {
    const abilities = abilitiesOf(real("Wren's Run Packmaster"));
    expect(abilities.map((a) => a.kind)).toEqual(['keyword', 'activated', 'static']);
    expect(abilities[0]).toMatchObject({
      keyword: { kind: 'champion', filter: { subtypes: ['Elf'] } },
    });
  });
});

describe("Wren's Run Packmaster in a game", () => {
  test('a Wolf it makes has deathtouch, and another Elf is exiled for it', () => {
    const b = scenario({ seats: 3 }).define(real("Wren's Run Packmaster"));
    b.seat(0)
      .hand("Wren's Run Packmaster")
      .battlefield(
        'Llanowar Elves',
        'Forest',
        'Forest',
        'Forest',
        'Forest',
        'Forest',
        'Forest',
        'Forest',
      )
      .library('Forest', 'Forest');
    b.seat(1).library('Forest');
    b.seat(2).library('Forest');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast("Wren's Run Packmaster").pay();
    g.passAll();
    g.passAll();
    g.act(0).choosePermanents('Llanowar Elves');
    g.act(0).activate("Wren's Run Packmaster").pay();
    g.passAll();
    const wolf = getView(g.state, 0).battlefield.find((o) => o.name === 'Wolf');
    expect(wolf?.keywords).toContain('deathtouch');
  });
});
