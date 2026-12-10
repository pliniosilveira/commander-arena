// Hail, Caesar - Fallout deck, group "counters": the REAL Oracle text of ED-E, Craig Boone, Overseer of Vault 76, Yes Man, Diamond City and Butch DeLoria (the corpus's golden.jsonl, taken from
// the issue) goes through the grammar as a card with no override, is defined in an engine scenario and played through applyAction.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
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
  return imported.definition;
}

const NAMES = [
  'ED-E, Lonesome Eyebot',
  'Butch DeLoria, Tunnel Snake',
  'Diamond City',
  'Overseer of Vault 76',
];

describe('the cards of the group read as supported and valid', () => {
  for (const name of NAMES) {
    test(name, () => {
      expect(validateCard(real(name))).toEqual([]);
    });
  }
});

describe('ED-E: "Whenever you attack, if the number of attacking creatures is greater than the number of quest counters on ED-E, put a quest counter on it" (CR 603.4)', () => {
  const ede = real('ED-E, Lonesome Eyebot');

  const attack = (quest: number, attackers: readonly string[]) => {
    const g = scenario()
      .define(ede)
      .seat(0)
      .battlefield(ede.name, { counters: quest === 0 ? {} : { quest } })
      .battlefield('Grizzly Bears')
      .battlefield('Typhoid Rats')
      .seat(1)
      .battlefield('Forest')
      .at('precombatMain')
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([...attackers]);
    g.passAll();
    return g;
  };

  test('more attackers than quest counters puts one counter on it', () => {
    const g = attack(0, ['Grizzly Bears']);
    g.expect.counters(ede.name, { quest: 1 });
    g.expect.invariants();
  });

  test('as many attackers as counters: the ability does not trigger', () => {
    const g = attack(2, [ede.name, 'Grizzly Bears']);
    g.expect.counters(ede.name, { quest: 2 });
    g.expect.invariants();
  });

  test('three attackers against two counters: one more counter', () => {
    const g = attack(2, [ede.name, 'Grizzly Bears', 'Typhoid Rats']);
    g.expect.counters(ede.name, { quest: 3 });
    g.expect.invariants();
  });
});

describe('Butch DeLoria: "{1}{B}: Put a menace counter on another target creature. It becomes a Rogue in addition to its other types."', () => {
  const butch = real('Butch DeLoria, Tunnel Snake');

  const build = () =>
    scenario()
      .define(butch)
      .seat(0)
      .battlefield(butch.name)
      .battlefield('Swamp', 'Swamp')
      .battlefield('Grizzly Bears')
      .seat(1)
      .battlefield('Typhoid Rats')
      .at('precombatMain')
      .build();

  test('the target gets a menace counter (CR 122.1b) and the Rogue type with no end (CR 205.3d, 611.2a)', () => {
    const g = build();
    g.act(0).activate(butch.name, { ability: 2, targets: ['Typhoid Rats'], pay: true });
    g.passAll();
    g.expect.counters('Typhoid Rats', { menace: 1 });
    g.expect.derived('Typhoid Rats', {
      subtypes: ['Rat', 'Rogue'],
      keywords: ['deathtouch', 'menace'],
    });
    g.advanceTo('end');
    g.expect.derived('Typhoid Rats', {
      subtypes: ['Rat', 'Rogue'],
      keywords: ['deathtouch', 'menace'],
    });
    g.expect.invariants();
  });

  test('"another" target creature: Butch cannot target itself', () => {
    const g = build();
    expect(() =>
      g.act(0).activate(butch.name, { ability: 2, targets: [butch.name], pay: true }),
    ).toThrow();
  });
});

describe('Diamond City: "{T}: Move a shield counter from Diamond City onto target creature. Activate only if two or more creatures entered the battlefield under your control this turn."', () => {
  const city = real('Diamond City');

  const build = () =>
    scenario()
      .define(city)
      .seat(0)
      .battlefield(city.name, { counters: { shield: 1 } })
      .battlefield('Forest', 'Swamp')
      .hand('Llanowar Elves', 'Typhoid Rats')
      .seat(1)
      .battlefield('Grizzly Bears')
      .at('precombatMain')
      .build();

  test('refused until two creatures have entered under your control this turn (CR 602.5b)', () => {
    const g = build();
    expect(g.act(0).try.activate(city.name, { ability: 2 }).ok).toBe(false);
    g.act(0).cast('Llanowar Elves', { pay: true });
    g.passAll();
    expect(g.act(0).try.activate(city.name, { ability: 2 }).ok).toBe(false);
  });

  test('with two creatures entered, the shield counter moves onto the target creature, whoever controls it (CR 122.5)', () => {
    const g = build();
    g.act(0).cast('Llanowar Elves', { pay: true });
    g.passAll();
    g.act(0).cast('Typhoid Rats', { pay: true });
    g.passAll();
    g.act(0).activate(city.name, { ability: 2, targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.counters('Grizzly Bears', { shield: 1 });
    g.expect.counters(city.name, {});
    g.expect.invariants();
  });
});

describe('Overseer of Vault 76: "you may remove three quest counters from among permanents you control. When you do, put a +1/+1 counter on each creature you control and they gain vigilance until end of turn."', () => {
  const overseer = real('Overseer of Vault 76');

  const build = (overseerQuest: number, bearsQuest: number) =>
    scenario()
      .define(overseer)
      .seat(0)
      .battlefield(overseer.name, { counters: overseerQuest === 0 ? {} : { quest: overseerQuest } })
      .battlefield('Grizzly Bears', { counters: bearsQuest === 0 ? {} : { quest: bearsQuest } })
      .seat(1)
      .battlefield('Typhoid Rats')
      .at('precombatMain')
      .build();

  test('the counters come off any of your permanents; the reflexive ability counters and gives vigilance to each creature you control (CR 603.12)', () => {
    const g = build(1, 2);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).accept();
    g.expect.pending('chooseOption');
    g.act(0).chooseOption('quest counter on Overseer of Vault 76 (yours)');
    // The two counters left are on one permanent: nothing more to ask, exactly three come off.
    g.expect.counters(overseer.name, {});
    g.expect.counters('Grizzly Bears', {});
    g.passAll();
    g.expect.counters(overseer.name, { '+1/+1': 1 });
    g.expect.counters('Grizzly Bears', { '+1/+1': 1 });
    g.expect.counters('Typhoid Rats', {});
    g.expect.derived('Grizzly Bears', { keywords: ['vigilance'] });
    g.expect.derived(overseer.name, { keywords: ['vigilance'] });
    g.expect.invariants();
  });

  test('declining removes nothing and makes no reflexive ability', () => {
    const g = build(3, 0);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).decline();
    g.expect.counters(overseer.name, { quest: 3 });
    g.passAll();
    g.expect.counters(overseer.name, { quest: 3 });
    g.expect.derived('Grizzly Bears', { keywords: [] });
  });

  test('with fewer than three quest counters, accepting removes none and nothing follows (the ruling: exactly three)', () => {
    const g = build(1, 1);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.counters(overseer.name, { quest: 1 });
    g.expect.counters('Grizzly Bears', { quest: 1 });
    g.expect.derived('Grizzly Bears', { keywords: [] });
    g.expect.invariants();
  });
});
