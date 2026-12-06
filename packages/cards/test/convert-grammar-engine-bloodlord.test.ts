// Vampiric Bloodline deck, group E: Bloodlord of Vaasgoth, "Whenever you cast a Vampire creature spell, it gains bloodthirst 3." (REAL text of the golden corpus, no override),
// defined in an engine scenario and played through applyAction on three and four seats. Pins: CR 702.54a, 702.54c (Bloodthirst: counters when an opponent was dealt damage this
// turn, each instance separately), CR 614.12 (enters with counters), CR 400.7 (the spell and the permanent are different objects, so the keyword is kept with the spell until it enters),
// CR 707.10 (a copy of a spell is not cast). The CR text was not available to this session: the numbers are those the nearby engine code already cites.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const golden = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
).find((c) => c.name === 'Bloodlord of Vaasgoth');
if (golden === undefined) throw new Error('Bloodlord of Vaasgoth is not in the golden corpus');
const LORD = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);

const VAMPIRE = parsed('SYNTHETIC Vampire', 'Creature — Vampire', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const HUMAN = parsed('SYNTHETIC Human', 'Creature — Human', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const THIRSTY_VAMPIRE = parsed('SYNTHETIC Thirsty Vampire', 'Creature — Vampire', 'Bloodthirst 1', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
const BOLT = 'Lightning Bolt';

const table = (seats: 3 | 4, hand: readonly string[]) => {
  const b = scenario({ seats })
    .define(LORD.definition)
    .define(VAMPIRE)
    .define(HUMAN)
    .define(THIRSTY_VAMPIRE)
    .seat(0)
    .library(...FILLER)
    .hand(BOLT, ...hand)
    .battlefield('Bloodlord of Vaasgoth', 'Mountain', 'Swamp', 'Swamp', 'Swamp')
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER);
  if (seats === 4) b.seat(3).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('Bloodlord of Vaasgoth reads as supported', () => {
  test('supported, valid, no unread text', () => {
    expect(LORD.support.status).toBe('supported');
    expect(LORD.support.unparsed).toEqual([]);
    expect(validateCard(LORD.definition)).toEqual([]);
  });
});

describe.each([3, 4] as const)('on %i seats', (seats) => {
  test('an opponent was dealt damage: a Vampire creature spell enters with three +1/+1 counters', () => {
    const g = table(seats, [VAMPIRE.name]);
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.act(0).cast(VAMPIRE.name, { pay: true });
    g.expect.stack(['Bloodlord of Vaasgoth (ability)', VAMPIRE.name]);
    g.passAll();
    g.expect.counters(VAMPIRE.name, { '+1/+1': 3 });
    g.expect.pt(VAMPIRE.name, 4, 4);
    g.expect.invariants();
  });

  test('no opponent was dealt damage: the Vampire gains the keyword but enters with no counters', () => {
    const g = table(seats, [VAMPIRE.name]);
    g.act(0).cast(VAMPIRE.name, { pay: true });
    g.passAll();
    g.expect.counters(VAMPIRE.name, {});
  });

  test('a creature that is not a Vampire is not given it', () => {
    const g = table(seats, [HUMAN.name]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast(HUMAN.name, { pay: true });
    g.expect.stack([HUMAN.name]);
    g.passAll();
    g.expect.counters(HUMAN.name, {});
  });

  test('instances add up (CR 702.54c): a printed bloodthirst 1 and the granted 3 are four counters', () => {
    const g = table(seats, [THIRSTY_VAMPIRE.name]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast(THIRSTY_VAMPIRE.name, { pay: true });
    g.passAll();
    g.expect.counters(THIRSTY_VAMPIRE.name, { '+1/+1': 4 });
  });
});
