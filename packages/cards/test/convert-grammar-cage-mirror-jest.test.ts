// Mairsil, the Pretender (exile with a cage counter; the activated abilities of the cards you own in exile with cage counters, each once each turn; CR 613.1f, 108.3, 602.5b), Mirror of
// the Forebears (a copy of a creature of the chosen type until end of turn that is also an artifact; CR 707.9b) and Polymorphist's Jest (every creature of a target player becomes a 1/1
// blue Frog with no abilities; CR 611.2c, 613.1f, 613.4b). The real cards come from the golden corpus, read through the grammar only; the creatures are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
function real(name: string) {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
}
const MAIRSIL = real('Mairsil, the Pretender');
const MIRROR = real('Mirror of the Forebears');
const JEST = real("Polymorphist's Jest");

describe('the cards read', () => {
  test.each([MAIRSIL, MIRROR, JEST])('$definition.name is supported', (card) => {
    expect(card.support.unparsed).toEqual([]);
    expect(card.support.status).toBe('supported');
    expect(validateCard(card.definition)).toEqual([]);
  });

  test('Mairsil: the exile is optional as a whole and its static keeps each ability to once a turn', () => {
    const abilities = MAIRSIL.definition.faces[0]?.abilities;
    expect(abilities?.[0]).toMatchObject({ kind: 'triggered', optional: true });
    expect(abilities?.[1]).toMatchObject({
      kind: 'static',
      static: { withCounter: 'cage', youOwn: true, oncePerTurnEach: true },
    });
  });
});

const PUMPER = parsed(
  'SYNTHETIC Cage Pumper',
  'Creature — Bear',
  '{0}: ~ gets +1/+0 until end of turn.',
  { manaCost: '{0}', power: '1', toughness: '1' },
);

describe('the real cards in a game', () => {
  test('Mairsil exiles a creature card from the graveyard and uses its ability once a turn', () => {
    const g = scenario({ seats: 3 })
      .define(MAIRSIL.definition)
      .define(PUMPER)
      .seat(0)
      .hand(MAIRSIL.definition.name)
      .graveyard(PUMPER.name)
      .battlefield('Island', 'Island', 'Swamp', 'Mountain')
      .seat(1)
      .seat(2)
      .build();
    g.act(0).cast(MAIRSIL.definition.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(PUMPER.name, 'exile');
    g.expect.counters(PUMPER.name, { cage: 1 });
    const name = MAIRSIL.definition.name;
    g.act(0).activate(name).pay();
    g.passAll();
    g.expect.pt(name, 5, 4);
    expect(g.act(0).try.activate(name).ok).toBe(false);
  });
});
