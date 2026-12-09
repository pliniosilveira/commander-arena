// The Avengers Assemble deck (issue 82), group "triggers": the REAL Oracle text of Captain America, Living Legend (the corpus's golden.jsonl, taken from the issue) goes through the grammar as
// a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. The abilities of
// each real card are also the ones of its SYNTHETIC sibling of the engine fixtures (`synthetic-avengers-triggers.ts`), which the engine tests play. Pins: CR 701.26a (tap), CR 508.1f
// (declaring an attacker taps it), CR 603.2 and 603.4 (a trigger and its "if" are read as the event happens).
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';
import { syntheticCard as storedCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(
    fromGoldenCard(card),
    undefined,
    NO_OVERRIDES,
    undefined,
    undefined,
    () => undefined,
  );
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');
const TOUCH = 'SYNTHETIC Frost Touch'; // tap target creature

const captain = real('Captain America, Living Legend');
const hawkeye = real('Hawkeye, Avenging Archer');
const love = real('Love on the Battlefield');
const jocasta = real('Jocasta, Automaton Avenger');
const witch = real('Scarlet Witch, Chaotic Avenger');

describe('every card is valid and has the abilities of its SYNTHETIC sibling', () => {
  test.each([
    ['Captain America, Living Legend', captain, 'SYNTHETIC Untapping Captain'],
    ['Hawkeye, Avenging Archer', hawkeye, 'SYNTHETIC Reaching Archer'],
    ['Love on the Battlefield', love, 'SYNTHETIC Pair Rally'],
    ['Jocasta, Automaton Avenger', jocasta, 'SYNTHETIC Returning Automaton'],
    ['Scarlet Witch, Chaotic Avenger', witch, 'SYNTHETIC Chaos Witch'],
  ] as const)('%s', (_name, card, sibling) => {
    expect(validateCard(card)).toEqual([]);
    expect(card.faces[0]?.abilities).toEqual(syntheticCard(sibling).faces[0]?.abilities);
  });
});

describe('Captain America, Living Legend', () => {
  const board = (step: 'precombatMain' | 'beginningOfCombat' = 'precombatMain') =>
    scenario()
      .define(captain)
      .define(syntheticCard(TOUCH))
      .seat(0)
      .library(...LIBRARY)
      .hand(TOUCH, TOUCH)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .battlefield(captain.name)
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'spider' })
      .at(step, { active: 0 })
      .build();

  test('a creature of yours that attacks is untapped again after the trigger (vigilance for the first tap)', () => {
    const g = board('beginningOfCombat');
    g.passAll();
    g.expect.pending('declareAttackers', 0);
    g.act(0).attack('bears');
    g.passAll();
    g.expect.tapped('bears', false);
    g.expect.invariants();
  });

  test('only the first tap of the turn: a second tap effect leaves it tapped', () => {
    const g = board();
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.tapped('bears', false);
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.tapped('bears');
  });

  test('a creature of an opponent that is tapped stays tapped', () => {
    const g = board();
    g.act(0).cast(`${TOUCH}[0]`, { targets: ['spider'], pay: true });
    g.passAll();
    g.expect.tapped('spider');
  });
});

describe('what the new rules do not read stays unsupported (never half-executed)', () => {
  const unsupported = (name: string, typeLine: string, text: string) => {
    const imported = parseOnly(
      storedCard({ name, typeLine, oracleText: text.replaceAll('~', name) }),
    );
    expect(imported.support.status, text).toBe('unsupported');
  };

  test('"return it to the battlefield tapped and attacking" with nothing before it', () => {
    const imported = parseOnly(
      spellCard('Zorp', 'Return it to the battlefield tapped and attacking.'),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('"if this card is in your graveyard" with another trigger event than an attack of a commander', () => {
    unsupported(
      'Zorp',
      'Creature — Human',
      'Whenever you attack, if this card is in your graveyard, you may return it to the battlefield tapped and attacking.',
    );
  });

  test('"exactly three creatures" with the keyword grant on the creatures of a trigger that is not an attack batch', () => {
    unsupported(
      'Zorp',
      'Creature — Human',
      'Whenever ~ attacks, those creatures gain first strike until end of turn.',
    );
  });

  test('"during an opponent\'s turn" is not the tap trigger of the group', () => {
    unsupported(
      'Zorp',
      'Creature — Human',
      "Whenever a creature you control becomes tapped during an opponent's turn, untap it.",
    );
  });
});
