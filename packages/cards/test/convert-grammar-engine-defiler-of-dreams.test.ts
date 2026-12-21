// Defiler of Dreams (issue 1164, the Minn deck): the REAL card of the golden corpus, read through the grammar only and played through applyAction. "As an additional cost to cast blue
// permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way. This effect reduces only the amount of blue mana you pay." is the engine's
// `payLifeColorReduction` (CR 118.8, 118.8b, 601.2b, 601.2f, 118.7), and "Whenever you cast a blue permanent spell, draw a card." a cast trigger of blue spells that are not instants or
// sorceries (CR 110.4b, 601.2i, 603.2). Stand-ins are the engine's real fixtures; the second Defiler is the blue permanent spell cast.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const DREAMS = real('Defiler of Dreams');
const IN_HAND = { name: DREAMS.name, zone: 'hand' as const };
const ON_FIELD = { name: DREAMS.name, zone: 'battlefield' as const };
const LIBRARY = ['Island', 'Island', 'Island', 'Island'];

describe('Defiler of Dreams', () => {
  test('reads as flying, the optional life cost of blue permanent spells and a cast trigger of blue permanent spells', () => {
    const abilities = DREAMS.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => a.kind)).toEqual(['keyword', 'static', 'triggered']);
    expect(abilities[1]).toEqual({
      kind: 'static',
      static: {
        kind: 'payLifeColorReduction',
        spells: { notTypes: ['instant', 'sorcery'], colors: ['U'], controller: 'you' },
        life: 2,
        colors: ['U'],
      },
    });
    const trigger = JSON.stringify(abilities[2]);
    expect(trigger).toContain('"castSpell"');
    expect(trigger).toContain('"notTypes":["instant","sorcery"]');
    expect(trigger).toContain('"colors":["U"]');
  });

  test('a second Defiler: 2 life take {U} off its {3}{U}{U}, and the first one draws a card', () => {
    const g = scenario()
      .define(DREAMS)
      .seat(0)
      .hand(DREAMS.name)
      .library(...LIBRARY)
      .battlefield(DREAMS.name, 'Island', 'Island', 'Island', 'Island', 'Island')
      .build();
    g.act(0).cast(IN_HAND);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.life(0, 38);
    expect(g.find({ name: 'Island', zone: 'battlefield' }).filter((o) => !o.tapped)).toHaveLength(
      1,
    );
    // The draw trigger is above the spell (CR 601.2i, 603.3).
    g.expect.stack([`${DREAMS.name} (ability)`, DREAMS.name]);
    g.passAll();
    g.expect.handSize(0, 1);
    g.passAll();
    expect(g.find(ON_FIELD)).toHaveLength(2);
  });

  test('declining pays the whole {3}{U}{U} and no life; the trigger still draws', () => {
    const g = scenario()
      .define(DREAMS)
      .seat(0)
      .hand(DREAMS.name)
      .library(...LIBRARY)
      .battlefield(DREAMS.name, 'Island', 'Island', 'Island', 'Island', 'Island')
      .build();
    g.act(0).cast(IN_HAND, { lifeForReduction: false, pay: true });
    g.expect.life(0, 40);
    expect(g.find({ name: 'Island', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(5);
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test('with four lands the second Defiler is castable only by paying the life, which the engine takes as chosen', () => {
    const g = scenario()
      .define(DREAMS)
      .seat(0)
      .hand(DREAMS.name)
      .library(...LIBRARY)
      .battlefield(DREAMS.name, 'Island', 'Island', 'Island', 'Island')
      .build();
    g.expect.legal(0, { cast: IN_HAND });
    g.act(0).cast(IN_HAND, { pay: true });
    g.expect.life(0, 38);
    g.passAll();
    g.passAll();
    expect(g.find(ON_FIELD)).toHaveLength(2);
  });

  test('a blue instant is no permanent spell: no life is asked and nothing is drawn', () => {
    const g = scenario()
      .define(DREAMS)
      .seat(0)
      .hand('Divination')
      .library(...LIBRARY)
      .battlefield(DREAMS.name, 'Island', 'Island', 'Island')
      .build();
    g.act(0).cast('Divination', { pay: true });
    g.expect.life(0, 40);
    g.expect.stack(['Divination']);
    g.passAll();
    // Divination's own two cards, no third.
    g.expect.handSize(0, 2);
  });

  test('a green permanent spell: no life is asked, no reduction, nothing is drawn', () => {
    const g = scenario()
      .define(DREAMS)
      .seat(0)
      .hand('Grizzly Bears')
      .library(...LIBRARY)
      .battlefield(DREAMS.name, 'Forest', 'Forest')
      .build();
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.expect.life(0, 40);
    g.expect.stack(['Grizzly Bears']);
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test("an opponent's blue permanent spell is neither reduced nor drawn for", () => {
    const g = scenario()
      .define(DREAMS)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DREAMS.name)
      .seat(1)
      .hand(DREAMS.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(IN_HAND, { pay: true });
    g.expect.life(1, 40);
    g.expect.stack([DREAMS.name]);
    g.passAll();
    g.expect.handSize(0, 0);
  });
});
