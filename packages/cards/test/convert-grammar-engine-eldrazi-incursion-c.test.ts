// The Eldrazi Incursion deck (issue 115), group C: "When you cast this spell" abilities that work over each opponent, and counters on colorless creatures. REAL cards of the golden corpus
// read through the grammar only (no override), defined in an engine scenario and played through applyAction on three and four seats: Titans' Vanguard ("When you cast this spell and
// whenever this creature attacks, put a +1/+1 counter on each colorless creature you control", CR 601.2i, 603.2c, 508.1, 122.6).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const VANGUARD = real("Titans' Vanguard");
const BEARS = 'Grizzly Bears'; // {1}{G}, green
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;
// SYNTHETIC: a colorless creature with no abilities.
const DRONE = parsed('SYNTHETIC Colorless Drone', 'Creature — Eldrazi Drone', '', {
  manaCost: '{2}',
  power: '2',
  toughness: '2',
  colors: [],
});

describe('the cards read', () => {
  test.each([VANGUARD])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test("Titans' Vanguard: one ability, two events (the cast of the spell itself and its attack), the same counters", () => {
    const triggered = VANGUARD.card.definition.faces[0]?.abilities.filter(
      (a) => a.kind === 'triggered',
    );
    const effect = {
      kind: 'addCounters',
      objects: {
        kind: 'each',
        filter: { zone: 'battlefield', types: ['creature'], colorless: true, controller: 'you' },
      },
      counter: '+1/+1',
      count: 1,
    };
    expect(triggered).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'you', self: true },
        effect,
      },
      { kind: 'triggered', trigger: { kind: 'attacks', what: { kind: 'this' } }, effect },
    ]);
  });
});

describe("Titans' Vanguard (CR 601.2i, 603.2c, 508.1, 122.6)", () => {
  const NAME = VANGUARD.golden.name;
  const table = (seats: 3 | 4) => {
    const b = scenario({ seats })
      .define(VANGUARD.card.definition)
      .define(DRONE)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Mountain', 'Forest', 'Forest', 'Forest', 'Forest', DRONE.name, BEARS)
      .seat(1)
      .library(...FILLER)
      .battlefield(DRONE.name)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('cast: the trigger resolves before the spell, so only the colorless creatures already there get a counter (the ruling), and only the caster’s', () => {
    const g = table(4);
    g.act(0).cast(NAME, { pay: true });
    g.expect.stack([`${NAME} (ability)`, NAME]);
    g.passAll();
    g.expect.counters({ name: DRONE.name, seat: 0 }, { '+1/+1': 1 });
    g.expect.counters(BEARS, {});
    g.expect.counters({ name: DRONE.name, seat: 1 }, {});
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    g.expect.counters(NAME, {});
  });

  test('attack: every colorless creature its controller has, itself included (devoid: colorless), gets a counter', () => {
    const g = scenario({ seats: 3 })
      .define(VANGUARD.card.definition)
      .define(DRONE)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME, DRONE.name, BEARS)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NAME, { player: 2 });
    g.passAll();
    g.expect.counters(NAME, { '+1/+1': 1 });
    g.expect.counters(DRONE.name, { '+1/+1': 1 });
    g.expect.counters(BEARS, {});
    g.expect.pt(NAME, 6, 6);
  });

  test('the ruling: countered in response, the trigger still resolves', () => {
    const counter = parsed('SYNTHETIC Vanguard Denial', 'Instant', 'Counter target spell.', {
      manaCost: '{0}',
    });
    const g = scenario({ seats: 3 })
      .define(VANGUARD.card.definition)
      .define(DRONE)
      .define(counter)
      .seat(0)
      .library(...FILLER)
      .hand(NAME)
      .battlefield('Mountain', 'Forest', 'Forest', 'Forest', 'Forest', DRONE.name)
      .seat(1)
      .library(...FILLER)
      .hand(counter.name)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.pass(0);
    g.act(1).cast(counter.name, { targets: [NAME], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.counters(DRONE.name, { '+1/+1': 1 });
  });
});
