// The Call the Spirits group of Aura of Silence, Daxos the Returned and Karmic Justice (issue 227): the REAL cards of the golden corpus go through the grammar with no override and are
// played through applyAction. Pins: CR 601.2f (a cost increase for the spells of the opponents), 122.1 and 604.3 (experience counters define the Spirit's power and toughness),
// 701.8a and 603.10a (destruction by a spell or ability an opponent controls, the permanent with the ability included). The other cards are SYNTHETIC stand-ins, named so.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const corpus = parseGolden(readFileSync(CORPUS, 'utf8'));

function real(name: string) {
  const golden = corpus.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`the golden corpus has no ${name}`);
  return importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
}

const SILENCE = real('Aura of Silence');
const DAXOS = real('Daxos the Returned');
const JUSTICE = real('Karmic Justice');

const RELIC = parsed('SYNTHETIC Plain Relic', 'Artifact', '', { manaCost: '{1}' });
const CHARM = parsed('SYNTHETIC Plain Charm', 'Enchantment', '', { manaCost: '{0}' });
const BEAR = parsed('SYNTHETIC Plain Bear', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const SMASH = parsed('SYNTHETIC Smashing', 'Instant', 'Destroy target permanent.', {
  manaCost: '{0}',
});
const FILLER = Array.from({ length: 10 }, () => 'Island');

const table = (cards: readonly CardDefinition[]) => {
  const b = scenario({ seats: 3 });
  for (const card of [...cards, RELIC, CHARM, BEAR, SMASH]) b.define(card);
  return b;
};

describe('the three cards', () => {
  test('are fully supported with no override', () => {
    for (const card of [SILENCE, DAXOS, JUSTICE]) {
      expect(card.support.unparsed).toEqual([]);
      expect(card.support.reasons).toEqual([]);
      expect(card.support.status).toBe('supported');
    }
  });
});

describe('Aura of Silence', () => {
  const g = (mine: boolean, lands: number) =>
    table([SILENCE.definition])
      .seat(0)
      .battlefield(SILENCE.definition.name, 'Island')
      .hand(RELIC.name, BEAR.name)
      .library(...FILLER)
      .seat(1)
      .hand(RELIC.name, BEAR.name)
      .battlefield('Island', { count: lands })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: mine ? 0 : 1 })
      .build();

  test("an opponent's artifact costs {2} more; a creature does not", () => {
    const short = g(false, 2);
    expect(short.act(1).try.cast(RELIC.name).ok).toBe(false);
    const enough = g(false, 3);
    enough.act(1).cast(RELIC.name, { pay: true });
    enough.passAll();
    enough.expect.zone(RELIC.name, 'battlefield', { seat: 1 });
    const creature = g(false, 1);
    creature.act(1).cast(BEAR.name, { pay: true });
    creature.passAll();
  });

  test('your own spells cost nothing more', () => {
    const own = g(true, 1);
    // One Island pays {1}: no tax on your own spell.
    own.act(0).cast(RELIC.name, { pay: true });
    own.passAll();
  });
});

describe('Daxos the Returned', () => {
  test('an enchantment spell gives a counter, and the Spirit is as big as the counters', () => {
    const g = table([DAXOS.definition])
      .seat(0)
      .battlefield(DAXOS.definition.name, 'Plains', 'Swamp', 'Island')
      .hand(CHARM.name, CHARM.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast({ name: CHARM.name, nth: 0 }, { pay: true });
    g.passAll();
    g.act(0).activate(DAXOS.definition.name).pay();
    g.passAll();
    g.expect.pt('Spirit', 1, 1);
    g.act(0).cast({ name: CHARM.name, zone: 'hand' }, { pay: true });
    g.passAll();
    g.expect.pt('Spirit', 2, 2);
    g.expect.invariants();
  });
});

describe('Karmic Justice', () => {
  test("an opponent's destroy of your noncreature permanent lets you destroy theirs", () => {
    const g = table([JUSTICE.definition])
      .seat(0)
      .battlefield(JUSTICE.definition.name, RELIC.name)
      .library(...FILLER)
      .seat(1)
      .hand(SMASH.name)
      .battlefield(RELIC.name, BEAR.name)
      .library(...FILLER)
      .seat(2)
      .battlefield(RELIC.name)
      .library(...FILLER)
      .at('precombatMain', { active: 0, priority: 1 })
      .build();
    g.act(1).cast(SMASH.name, {
      targets: [{ name: RELIC.name, zone: 'battlefield', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.act(0).chooseTargets({ name: BEAR.name, zone: 'battlefield', seat: 1 });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.noObject(BEAR.name, { zone: 'battlefield' });
    g.expect.invariants();
  });
});
