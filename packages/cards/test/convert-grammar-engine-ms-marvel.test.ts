// Ms. Marvel, Kamala Khan (voltron dinosaur deck, issue 947): the REAL Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played
// through applyAction, at tables of three and four seats. Pins: CR 601.2 and 603.2 (the trigger of a cast spell that targets a creature you control), CR 604.3a (an ability a resolving
// effect gives that sets power is not characteristic-defining), CR 613.4b (so it sets base power in layer 7b), CR 613.4c (counters and "+N/+N" effects apply on top), CR 611.3a (the
// count follows the hand while the effect lasts), CR 611.2a (it ends with the turn).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const MARVEL = 'Ms. Marvel, Kamala Khan';
const BEARS = 'Grizzly Bears';
const marvel = real(MARVEL);
const PUMP = parsed(
  'SYNTHETIC Parsed Pump',
  'Instant',
  'Target creature you control gets +1/+1 until end of turn.',
  { manaCost: '{U}', colors: ['U'] },
);
const SHRINK = parsed(
  'SYNTHETIC Parsed Shrink',
  'Instant',
  'Target creature an opponent controls gets -1/-1 until end of turn.',
  { manaCost: '{U}', colors: ['U'] },
);
const SIP = parsed('SYNTHETIC Parsed Sip', 'Sorcery', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const FILLER = Array.from({ length: 12 }, () => 'Island');

describe('Ms. Marvel, Kamala Khan is valid and supported', () => {
  test('validateCard finds nothing', () => {
    expect(validateCard(marvel)).toEqual([]);
  });
});

describe.each([3, 4])('Ms. Marvel at a table of %i seats', (seats) => {
  const board = () => {
    const b = scenario({ seats })
      .define(marvel)
      .define(PUMP)
      .define(SHRINK)
      .define(SIP)
      .seat(0)
      .library(...FILLER)
      .hand(PUMP.name, PUMP.name, PUMP.name, SHRINK.name, SIP.name)
      .battlefield('Island', 'Island', 'Island', MARVEL)
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS);
    for (let i = 2; i < seats; i++) b.seat(i).library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('a spell that targets her draws a card and sets her base power to the cards in hand', () => {
    const g = board();
    g.expect.pt(MARVEL, 1, 4);
    g.act(0).cast(`${PUMP.name}[0]`, { targets: [MARVEL], pay: true });
    // The trigger resolves first: four cards are left in hand and it draws one (five), then the spell gives +1/+1 on top of the base power.
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(5);
    g.expect.pt(MARVEL, 6, 5);
    g.expect.invariants();
  });

  test('the base power follows the hand until end of turn and goes with the turn', () => {
    const g = board();
    g.act(0).cast(`${PUMP.name}[0]`, { targets: [MARVEL], pay: true });
    g.passAll();
    g.act(0).cast(`${SIP.name}[0]`, { pay: true });
    g.passAll();
    // Four after the Sip is cast, five after it draws; the pump's +1/+1 remains.
    g.expect.pt(MARVEL, 6, 5);
    g.act(0).cast(`${PUMP.name}[0]`, { targets: [MARVEL], pay: true });
    g.passAll();
    g.expect.pt(MARVEL, 7, 6);
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(MARVEL, 1, 4);
  });

  test('a spell that targets another creature does not trigger it', () => {
    const g = board();
    g.act(0).cast(`${SHRINK.name}[0]`, { targets: [BEARS], pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand.length).toBe(4);
    g.expect.pt(MARVEL, 1, 4);
  });

  test('counters apply on top of the base power (CR 613.4b, 613.4c)', () => {
    const b = scenario({ seats })
      .define(marvel)
      .define(PUMP)
      .seat(0)
      .library(...FILLER)
      .hand(PUMP.name, PUMP.name)
      .battlefield('Island', 'Island')
      .battlefield(MARVEL, { counters: { '+1/+1': 2 } })
      .seat(1)
      .library(...FILLER);
    for (let i = 2; i < seats; i++) b.seat(i).library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.expect.pt(MARVEL, 3, 6);
    g.act(0).cast(`${PUMP.name}[0]`, { targets: [MARVEL], pay: true });
    g.passAll();
    // One card left in hand and one drawn: base power 2, plus two counters and the pump.
    g.expect.pt(MARVEL, 5, 7);
  });
});
