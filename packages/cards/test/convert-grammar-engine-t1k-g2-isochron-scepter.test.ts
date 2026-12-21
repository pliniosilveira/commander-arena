// Isochron Scepter (top-1000 group G2), read from its real Oracle text and run by the engine: "Imprint — When ~ enters, you may exile an instant card with mana value 2 or less from your
// hand." and "{2}, {T}: You may copy the exiled card. If you do, you may cast the copy without paying its mana cost." The instants of the hands are SYNTHETIC, named so.
// Pins (read from the CR text): CR 607.2a (linked abilities: the card exiled with the permanent), CR 707.12 (copy of a card, cast without paying), CR 608.2g and 118.9 (casting as an
// effect resolves, without paying the mana cost), CR 202.3 (mana value), CR 400.7 (a permanent that leaves and returns is a new object: no link).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const SCEPTER = real('Isochron Scepter');
const instant = (name: string, mana: string, text: string, type = 'Instant') =>
  parsed(`SYNTHETIC ${name}`, type, text, { manaCost: mana, colors: ['W'] });
const GAIN = instant('Gain Three', '{W}', 'You gain 3 life.');
const TWOMV = instant('Two Mana Gain', '{1}{W}', 'You gain 2 life.');
const BIG = instant('Big Gain', '{2}{W}', 'You gain 10 life.');
const SORCERY = instant('Sorcery Gain', '{W}', 'You gain 5 life.', 'Sorcery');
const FILLER = Array.from({ length: 10 }, () => 'Plains');

function start(hand: readonly string[], seats: 2 | 3 | 4 = 2) {
  let b = scenario({ seats })
    .define(SCEPTER)
    .define(GAIN)
    .define(TWOMV)
    .define(BIG)
    .define(SORCERY)
    .seat(0)
    .hand(SCEPTER.name, ...hand)
    .battlefield('Island', { count: 6 })
    .library(...FILLER)
    .seat(1)
    .library(...FILLER);
  if (seats > 2) b = b.seat(2).library(...FILLER);
  if (seats > 3) b = b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}
type Game = ReturnType<typeof start>;

/** The question after the copy is made: the copy alone is offered (never the card), and the answer is it, or nothing to decline. */
function answerCopy(g: Game, cast: boolean): void {
  const d = g.state.pending;
  expect(d?.kind).toBe('chooseCards');
  const legal = d?.kind === 'chooseCards' ? d.legal : [];
  expect(legal).toHaveLength(1);
  const [copy] = legal;
  if (cast && copy !== undefined) g.act(0).chooseCards(copy);
  else g.act(0).chooseCards();
}

/** Casts the Scepter and answers the imprint: with `card`, or `null` to decline. */
function imprint(g: Game, card: string | null): void {
  g.act(0).cast(SCEPTER.name, { pay: true });
  g.passAll();
  if (card === null) {
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).decline();
    return;
  }
  g.act(0).accept();
  if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards(card);
}

describe('the real card is valid and lowered as linked abilities', () => {
  test('validateCard', () => {
    expect(validateCard(SCEPTER as CardDefinition)).toEqual([]);
  });

  test('the parsed abilities', () => {
    const [enters, activated] = SCEPTER.faces[0]?.abilities ?? [];
    expect(enters).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'moveToZone',
        objects: {
          kind: 'choose',
          filter: {
            zone: 'hand',
            types: ['instant'],
            manaValue: { cmp: 'atMost', value: 2 },
            controller: 'you',
          },
        },
        to: 'exile',
        linked: true,
      },
    });
    expect(activated).toMatchObject({
      kind: 'activated',
      effect: { kind: 'copyCardAndCast', objects: { kind: 'linkedExile' } },
    });
  });
});

describe('the grammar reads the wording and nothing near it (SYNTHETIC lines)', () => {
  const imprintText = (line: string) =>
    `Imprint — When ~ enters, you may exile ${line} from your hand.\n{2}, {T}: You may copy the exiled card. If you do, you may cast the copy without paying its mana cost.`;
  const read = (line: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Scepter Variant',
        typeLine: 'Artifact',
        manaCost: '{2}',
        oracleText: imprintText(line),
      }),
    );

  test('a sorcery card with a higher bound reads the same way', () => {
    expect(read('a sorcery card with mana value 3 or less').support.status).toBe('supported');
  });

  test.each([
    'an instant card with mana value 2 or more',
    'an instant card with mana value X or less',
    'an instant or sorcery card with mana value 2 or less',
  ])('another imprint noun is dropped, never half read: %s', (line) => {
    expect(read(line).support.status).toBe('unsupported');
  });

  test.each([
    '{2}, {T}: You may copy the exiled card.',
    '{2}, {T}: You may copy the exiled card. If you do, you may cast the copy.',
    '{2}, {T}: Copy the exiled card. You may cast the copy without paying its mana cost.',
  ])('another copy wording is dropped: %s', (text) => {
    expect(dropped(text, 'artifact')).toBeDefined();
  });

  test('"the exiled card" with no ability that exiles one is unsupported', () => {
    const lone = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Lone Scepter',
        typeLine: 'Artifact',
        manaCost: '{2}',
        oracleText:
          '{2}, {T}: You may copy the exiled card. If you do, you may cast the copy without paying its mana cost.',
      }),
    );
    expect(lone.support.status).toBe('unsupported');
  });
});

describe.each([2, 3, 4] as const)('Isochron Scepter is played at %i seats', (seats) => {
  test('the imprint takes an instant of mana value 2 or less, not a bigger one and not a sorcery (CR 202.3)', () => {
    const g = start([GAIN.name, BIG.name, SORCERY.name, TWOMV.name], seats);
    g.act(0).cast(SCEPTER.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    expect(g.state.pending?.kind).toBe('chooseCards');
    const d = g.state.pending;
    const legal = d?.kind === 'chooseCards' ? [...d.legal].sort() : [];
    const id = (name: string) => g.id({ name, zone: 'hand', seat: 0 });
    expect(legal).toEqual([id(GAIN.name), id(TWOMV.name)].sort());
  });

  test('activating copies the exiled card and casts the copy free; the card stays exiled (CR 707.12, 607.2a)', () => {
    const g = start([GAIN.name], seats);
    imprint(g, GAIN.name);
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(1);
    g.act(0).activate(SCEPTER.name, { pay: true });
    g.passAll();
    answerCopy(g, true);
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone(GAIN.name, 'exile', { seat: 0 });
    // Again next turn: the same card is copied again (it was never moved).
    for (let i = 0; i < seats; i++) g.advanceTo('precombatMain', { turn: 'next' });
    g.act(0).activate(SCEPTER.name, { pay: true });
    g.passAll();
    answerCopy(g, true);
    g.passAll();
    g.expect.life(0, 46);
    g.expect.invariants();
  });

  test('the controller may decline the cast: no life, the card stays exiled', () => {
    const g = start([GAIN.name], seats);
    imprint(g, GAIN.name);
    g.act(0).activate(SCEPTER.name, { pay: true });
    g.passAll();
    answerCopy(g, false);
    g.passAll();
    g.expect.life(0, 40);
    // The copy that was not cast ceased to exist (CR 704.5e): the card alone is in exile.
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(1);
  });

  test('declining the imprint exiles nothing and the activation does nothing', () => {
    const g = start([GAIN.name], seats);
    imprint(g, null);
    g.expect.zone(GAIN.name, 'hand', { seat: 0 });
    g.act(0).activate(SCEPTER.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.zone(GAIN.name, 'hand', { seat: 0 });
  });

  test('an empty hand of instants imprints nothing and the activation does nothing', () => {
    const g = start([BIG.name, SORCERY.name], seats);
    imprint(g, null);
    g.expect.zone(BIG.name, 'hand', { seat: 0 });
    g.act(0).activate(SCEPTER.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
  });
});

describe('a Scepter that left the battlefield and came back has no link (CR 400.7)', () => {
  test('the new object copies nothing, though the card is still in exile', () => {
    const bounce = instant('Bounce', '{2}{U}', 'Return target artifact to its owner’s hand.');
    const g = scenario()
      .define(SCEPTER)
      .define(GAIN)
      .define(bounce)
      .seat(0)
      .hand(SCEPTER.name, GAIN.name, bounce.name)
      .battlefield('Island', { count: 10 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    imprint(g, GAIN.name);
    g.act(0).cast(bounce.name, { targets: [SCEPTER.name], pay: true });
    g.passAll();
    g.expect.zone(SCEPTER.name, 'hand', { seat: 0 });
    imprint(g, null);
    g.expect.zone(GAIN.name, 'exile', { seat: 0 });
    g.act(0).activate(SCEPTER.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });
});
