// Chainer, Nightmare Adept through the grammar, from its REAL Oracle text (fixtures/corpus/golden.jsonl) with no override, played through applyAction on three seats:
// "Discard a card: You may cast a creature spell from your graveyard this turn. Activate only once each turn." (CR 601.2, 611.2a, 602.5b: each activation makes a permission of its own for one
// spell; the ability does not change when the spell may be cast) and "Whenever a nontoken creature you control enters, if you didn't cast it from your hand, it gains haste until your next
// turn." (CR 603.4, 601.2a, 400.7: a creature that was cast from another zone, put onto the battlefield by an effect, or cast from the command zone). The reanimation sorcery and the
// token maker are SYNTHETIC cards read through the grammar.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const CHAINER = real('Chainer, Nightmare Adept');
const CNAME = 'Chainer, Nightmare Adept';
const RAISE = parsed(
  'SYNTHETIC Parsed Raise Dead Creature',
  'Sorcery',
  'Return target creature card from your graveyard to the battlefield.',
  { manaCost: '{B}', colors: ['B'] },
);
const SPAWN = parsed(
  'SYNTHETIC Parsed Zombie Maker',
  'Sorcery',
  'Create a 2/2 black Zombie creature token.',
  { manaCost: '{B}', colors: ['B'] },
);
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const HASTE = { keywords: ['haste'] } as const;
const NO_HASTE = { keywords: [] } as const;

describe('Chainer is valid', () => {
  test('both abilities are read', () => {
    expect(validateCard(CHAINER)).toEqual([]);
    const abilities = CHAINER.faces[0]?.abilities ?? [];
    expect(abilities.map((a) => a.kind)).toEqual(['activated', 'triggered']);
    const activated = JSON.stringify(abilities[0]);
    expect(activated).toContain('"mayCastSpells"');
    expect(activated).toContain('"once":true');
    expect(JSON.stringify(abilities[1])).toContain('"wasNotCastFromHand":true');
  });
});

describe('the permission to cast a creature spell from the graveyard (CR 601.2, 611.2a)', () => {
  /** Seat 0 has Chainer, two creature cards in its graveyard, three different lands in hand, Forests; it is the precombat main phase of turn 3. */
  const table = (): ScenarioGame =>
    scenario({ seats: 3 })
      .define(CHAINER)
      .seat(0)
      .life(20)
      .hand('Plains', 'Swamp', 'Mountain')
      .battlefield(CNAME)
      .battlefield('Forest', { count: 6 })
      .graveyard('Grizzly Bears', { label: 'bears' })
      .graveyard('Llanowar Elves', { label: 'elves' })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('without the activation a creature card in the graveyard cannot be cast', () => {
    const g = table();
    expect(() => g.act(0).cast('bears', { pay: true })).toThrow();
  });

  test('discard a card, then cast a creature spell from the graveyard: the creature gets haste', () => {
    const g = table();
    g.act(0).activate(CNAME);
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.expect.zone('Plains', 'graveyard', { seat: 0 });
    g.act(0).cast('bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    // Cast from the graveyard, not from the hand: it gains haste (CR 603.4).
    g.expect.derived('Grizzly Bears', HASTE);
    g.expect.derived('Chainer, Nightmare Adept', NO_HASTE);
    g.expect.invariants();
  });

  test('the permission is for one spell: a second creature card cannot be cast', () => {
    const g = table();
    g.act(0).activate(CNAME);
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.act(0).cast('bears', { pay: true });
    g.passAll();
    expect(() => g.act(0).cast('elves', { pay: true })).toThrow();
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 0 });
  });

  test('"Activate only once each turn": a second activation in the same turn is refused', () => {
    const g = table();
    g.act(0).activate(CNAME);
    g.act(0).chooseCards('Plains');
    g.passAll();
    expect(g.act(0).try.activate(CNAME).ok).toBe(false);
  });

  test('the permission ends with the turn', () => {
    const g = table();
    g.act(0).activate(CNAME);
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.advanceTo('precombatMain', { turn: 6 });
    expect(() => g.act(0).cast('bears', { pay: true })).toThrow();
  });

  test('the permission is not used up by not casting: it lasts the turn, and ends with it', () => {
    const g = table();
    g.act(0).activate(CNAME);
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).cast('elves', { pay: true });
    g.passAll();
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0 });
  });

  test('the next turn of the controller, the ability can be activated again and gives a new permission', () => {
    const g = table();
    g.act(0).activate(CNAME);
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.act(0).cast('bears', { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 6 });
    g.act(0).activate(CNAME);
    g.act(0).chooseCards('Swamp');
    g.passAll();
    g.act(0).cast('elves', { pay: true });
    g.passAll();
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0 });
    g.expect.derived('Llanowar Elves', HASTE);
  });
});

describe('the haste of a creature that was not cast from the hand (CR 603.4, 601.2a, 400.7)', () => {
  const table = (
    extra: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario> = (b) => b,
  ) =>
    extra(
      scenario({ seats: 3 })
        .define(CHAINER)
        .define(RAISE)
        .define(SPAWN)
        .seat(0)
        .life(20)
        .battlefield(CNAME)
        .battlefield('Swamp', { count: 4 })
        .library(...FILLER),
    )
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a creature cast from the hand does not gain haste', () => {
    const g = table((b) => b.hand('Grizzly Bears').battlefield('Forest', { count: 2 }));
    g.act(0).cast('Grizzly Bears', { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.derived('Grizzly Bears', NO_HASTE);
    expect(g.state.stack).toHaveLength(0);
  });

  test('a creature put onto the battlefield by an effect gains haste, until your next turn', () => {
    const g = table((b) => b.hand(RAISE.faces[0]?.name ?? '').graveyard('Grizzly Bears'));
    g.act(0).cast(RAISE.faces[0]?.name ?? '', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.derived('Grizzly Bears', HASTE);
    g.advanceTo('precombatMain', { turn: 6 });
    g.expect.derived('Grizzly Bears', NO_HASTE);
  });

  test("a creature put onto the battlefield from an opponent's graveyard under your control gains haste", () => {
    const g = scenario({ seats: 3 })
      .define(CHAINER)
      .define(RAISE)
      .seat(0)
      .life(20)
      .hand(RAISE.faces[0]?.name ?? '')
      .battlefield(CNAME)
      .battlefield('Swamp')
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RAISE.faces[0]?.name ?? '', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.derived('Grizzly Bears', HASTE);
  });

  test('a token is not a nontoken creature: no haste', () => {
    const g = table((b) => b.hand(SPAWN.faces[0]?.name ?? ''));
    g.act(0).cast(SPAWN.faces[0]?.name ?? '', { pay: true });
    g.passAll();
    const [zombie] = g.find({ name: 'Zombie', zone: 'battlefield', seat: 0 });
    expect(zombie).toBeDefined();
    g.expect.derived('Zombie', NO_HASTE);
    expect(g.state.stack).toHaveLength(0);
  });

  test('a creature of an opponent that enters not from a hand does not trigger it', () => {
    const g = scenario({ seats: 3 })
      .define(CHAINER)
      .define(RAISE)
      .seat(0)
      .life(20)
      .battlefield(CNAME)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand(RAISE.faces[0]?.name ?? '')
      .battlefield('Swamp')
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.act(1).cast(RAISE.faces[0]?.name ?? '', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.derived('Grizzly Bears', NO_HASTE);
  });

  test('cast from the command zone: the commander gains haste, Chainer itself included', () => {
    const g = scenario({ seats: 3 })
      .define(CHAINER)
      .seat(0)
      .life(20)
      .commander(CNAME)
      .battlefield('Swamp', { count: 2 })
      .battlefield('Mountain', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(CNAME, { pay: true });
    g.passAll();
    g.expect.zone(CNAME, 'battlefield', { seat: 0 });
    g.expect.derived(CNAME, HASTE);
  });
});
