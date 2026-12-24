// Join forces ("Starting with you, each player may pay any amount of mana. ... where X is the total amount of mana paid this way.", CR 207.2c, 608.2c) and Spell Crumple's
// counter to the bottom of a library (CR 701.6a, 614.1a). The real cards come from the golden corpus, read through the grammar only; the other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
function real(name: string) {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
}
const AGLOW = real('Minds Aglow');
const TRAUMA = real('Shared Trauma');
const CRUMPLE = real('Spell Crumple');
const X = { kind: 'x' } as const;

describe('the cards read', () => {
  test.each([
    [AGLOW, 'draw'],
    [TRAUMA, 'mill'],
  ] as const)(
    '$definition.name is a payment by every player and then an X of them all',
    (card, kind) => {
      expect(card.support).toMatchObject({ status: 'supported', unparsed: [] });
      expect(validateCard(card.definition)).toEqual([]);
      expect(card.definition.faces[0]?.spell).toEqual({
        effect: { kind: 'payTogether', after: { kind, player: { kind: 'eachPlayer' }, count: X } },
      });
    },
  );

  test('Spell Crumple counters to the bottom and puts itself there', () => {
    expect(CRUMPLE.support).toMatchObject({ status: 'supported', unparsed: [] });
    expect(validateCard(CRUMPLE.definition)).toEqual([]);
    expect(CRUMPLE.definition.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'counter', bottomInstead: true },
        { kind: 'moveToZone', objects: { kind: 'thisSpell' }, to: 'library', position: 'bottom' },
      ],
    });
  });

  test('a total that nothing defines, or a payment with no sentence after it, is not read', () => {
    dropped('Starting with you, each player may pay any amount of mana.', 'sorcery');
    dropped(
      'Starting with you, each player may pay any amount of mana. Each player draws a card.',
      'sorcery',
    );
  });
});

describe('the cards play', () => {
  const LIBRARY = ['Island', 'Island', 'Island', 'Island', 'Island'];

  test('Minds Aglow: every player draws what all of them paid', () => {
    const g = scenario({ seats: 3 })
      .define(AGLOW.definition)
      .seat(0)
      .hand('Minds Aglow')
      .battlefield('Island', 'Island')
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .battlefield('Forest', 'Forest')
      .library(...LIBRARY)
      .build();
    g.act(0).cast('Minds Aglow').pay();
    g.passAll();
    g.act(0).chooseX(1);
    g.act(0).payAuto();
    g.act(2).chooseX(2);
    g.act(2).payAuto();
    for (const seat of [0, 1, 2] as const) g.expect.handSize(seat, 3);
    g.expect.stack([]);
  });

  test('Spell Crumple: both spells end on the bottom of their libraries', () => {
    const g = scenario({ seats: 3 })
      .define(CRUMPLE.definition)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library('Island')
      .seat(1)
      .battlefield('Grizzly Bears')
      .seat(2)
      .hand('Spell Crumple')
      .battlefield('Island', 'Island', 'Island')
      .library('Island')
      .build();
    g.act(0).cast('Lightning Bolt').targets(['Grizzly Bears']).pay();
    g.pass(0);
    g.pass(1);
    g.act(2).cast('Spell Crumple').targets(['Lightning Bolt']).pay();
    g.passAll();
    for (const [seat, name] of [
      [0, 'Lightning Bolt'],
      [2, 'Spell Crumple'],
    ] as const) {
      g.expect.zone(name, 'library', { seat });
      const bottom = g.state.seats[seat]?.library.at(-1);
      expect(bottom === undefined ? '' : g.state.objects[bottom]?.zone).toBe('library');
      expect(g.state.seats[seat]?.graveyard).toHaveLength(0);
    }
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
  });
});
