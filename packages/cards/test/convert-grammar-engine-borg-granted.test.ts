// The We Are The Borg deck (issue 80), group P: static abilities that give abilities to a group. REAL cards of the golden corpus read through the grammar only (no override), defined in
// an engine scenario and played through applyAction on three seats: Ambulatory Reactor ("Artifact creatures you control have \"{T}: Add {C}. Spend this mana only to cast an artifact
// spell or activate an ability of an artifact source.\"", CR 613.1f, 605.1a, 106.6, 302.6) and Extraction Integrant ("Artifact creatures you control have menace and \"Whenever a
// creature blocks this creature, that creature gets -1/-1 until end of turn.\"", CR 613.1f, 702.111b, 509.3d, 603.2).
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

const REACTOR = real('Ambulatory Reactor');
const INTEGRANT = real('Extraction Integrant');
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards read', () => {
  test.each([REACTOR, INTEGRANT])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Ambulatory Reactor: a granted mana ability that adds {C}, spendable on artifact spells and the abilities of artifact sources', () => {
    const grant = REACTOR.card.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'static' && a.static.kind === 'grantAbility',
    );
    expect(grant).toMatchObject({
      static: {
        subject: { kind: 'filter', filter: { types: ['artifact', 'creature'], controller: 'you' } },
        ability: {
          kind: 'mana',
          cost: [{ kind: 'tap' }],
          production: { kind: 'fixed', mana: ['C'] },
          spendOnly: { types: ['artifact'], alsoAbilities: true },
        },
      },
    });
  });

  test('Extraction Integrant: menace and a granted trigger of each creature that blocks the permanent', () => {
    const statics = (INTEGRANT.card.definition.faces[0]?.abilities ?? []).filter(
      (a) => a.kind === 'static',
    );
    expect(statics).toMatchObject([
      { static: { kind: 'grantKeyword', keyword: { kind: 'menace' } } },
      {
        static: {
          kind: 'grantAbility',
          ability: {
            kind: 'triggered',
            trigger: {
              kind: 'becomesBlockedBy',
              what: { kind: 'this' },
              by: { types: ['creature'] },
            },
            effect: {
              kind: 'modifyPt',
              objects: { kind: 'triggerSources' },
              power: -1,
              toughness: -1,
              duration: 'untilEndOfTurn',
            },
          },
        },
      },
    ]);
  });
});

describe('Ambulatory Reactor (CR 613.1f, 605.1a, 106.6, 302.6)', () => {
  const NAME = REACTOR.golden.name;
  const golem = parsed('SYNTHETIC Borg P Golem', 'Artifact Creature — Golem', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const trinket = parsed('SYNTHETIC Borg P Trinket', 'Artifact', '', { manaCost: '{1}' });
  const bear = parsed('SYNTHETIC Borg P Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
    colors: ['G'],
  });
  const pumper = parsed(
    'SYNTHETIC Borg P Pumper',
    'Artifact Creature — Golem',
    '{1}: ~ gets +1/+1 until end of turn.',
    { manaCost: '{3}', power: '1', toughness: '1' },
  );
  const livingPumper = parsed(
    'SYNTHETIC Borg P Living Pumper',
    'Creature — Bear',
    '{1}: ~ gets +1/+1 until end of turn.',
    { manaCost: '{2}{G}', power: '1', toughness: '1', colors: ['G'] },
  );
  const table = (
    opts: {
      readonly hand?: readonly string[];
      readonly mine?: readonly (string | { name: string; fresh: true })[];
      readonly theirs?: readonly string[];
      readonly active?: 0 | 1 | 2;
      readonly reactor?: boolean;
    } = {},
  ) => {
    const b = scenario({ seats: 3 })
      .define(REACTOR.card.definition)
      .define(golem)
      .define(trinket)
      .define(bear)
      .define(pumper)
      .define(livingPumper);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).hand(...(opts.hand ?? []));
    if (opts.reactor !== false) b.seat(0).battlefield(NAME);
    for (const card of opts.mine ?? []) {
      if (typeof card === 'string') b.seat(0).battlefield(card);
      else b.seat(0).battlefield(card.name, { fresh: true });
    }
    for (const card of opts.theirs ?? []) b.seat(1).battlefield(card);
    return b.at('precombatMain', { active: opts.active ?? 0, turn: 3 }).build();
  };

  test('an artifact creature you control taps for {C}, and so does the Reactor itself', () => {
    const g = table({ mine: [golem.name] });
    g.act(0).tapForMana(golem.name);
    g.expect.pool(0, { C: 1 });
    g.act(0).tapForMana(NAME);
    g.expect.pool(0, { C: 2 });
    g.expect.invariants();
  });

  test('the mana pays for an artifact spell', () => {
    const g = table({ hand: [trinket.name], mine: [golem.name] });
    g.act(0).tapForMana(golem.name);
    g.act(0).cast(trinket.name, { pay: true });
    g.passAll();
    g.expect.zone(trinket.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, {});
  });

  test('not for a nonartifact spell: the Forests pay and the restricted mana stays in the pool', () => {
    const g = table({ hand: [bear.name], mine: [golem.name, 'Forest', 'Forest'] });
    g.act(0).tapForMana(golem.name);
    g.act(0).cast(bear.name, { pay: true });
    g.passAll();
    g.expect.zone(bear.name, 'battlefield', { seat: 0 });
    g.expect.pool(0, { C: 1 });
  });

  test('the mana pays for an ability of an artifact source, not for one of a nonartifact', () => {
    const g = table({ mine: [golem.name, pumper.name] });
    g.act(0).tapForMana(golem.name);
    g.act(0).activate(pumper.name, { pay: true });
    g.passAll();
    g.expect.pool(0, {});
    g.expect.pt(pumper.name, 2, 2);

    const h = table({ mine: [golem.name, livingPumper.name] });
    h.act(0).tapForMana(golem.name);
    expect(h.act(0).try.activate(livingPumper.name).ok).toBe(false);
    h.expect.pool(0, { C: 1 });
  });

  test('an artifact that is not a creature has no such ability (the subject is artifact creatures)', () => {
    const g = table({ mine: [trinket.name] });
    expect(() => g.act(0).tapForMana(trinket.name)).toThrow(/no mana ability/);
  });

  test('a creature that is not an artifact has no such ability', () => {
    const g = table({ mine: [bear.name] });
    expect(() => g.act(0).tapForMana(bear.name)).toThrow(/no mana ability/);
  });

  test('the artifact creatures of an opponent do not have it, on either seat', () => {
    const g = table({ theirs: [golem.name], active: 1 });
    expect(() => g.act(1).tapForMana(golem.name)).toThrow(/no mana ability/);
    // The same on another seat's turn: the third seat's artifact creature is no more the Reactor controller's.
    const h = table({ theirs: [golem.name], active: 1 });
    expect(() => h.act(1).tapForMana(golem.name)).toThrow(/no mana ability/);
  });

  test('without the Reactor an artifact creature has no mana ability', () => {
    const g = table({ mine: [golem.name], reactor: false });
    expect(() => g.act(0).tapForMana(golem.name)).toThrow(/no mana ability/);
  });

  test('a creature that came under your control this turn cannot use the {T} ability (CR 302.6)', () => {
    const g = table({ mine: [{ name: golem.name, fresh: true }] });
    expect(() => g.act(0).tapForMana(golem.name)).toThrow(/summoning sick/);
    g.expect.pool(0, {});
    // The Reactor has been there since the turn began: it taps.
    g.act(0).tapForMana(NAME);
    g.expect.pool(0, { C: 1 });
  });
});

describe('Extraction Integrant (CR 613.1f, 702.111b, 509.3d, 603.2)', () => {
  const NAME = INTEGRANT.golden.name;
  const golem = parsed('SYNTHETIC Borg P Attacker Golem', 'Artifact Creature — Golem', '', {
    manaCost: '{2}',
    power: '2',
    toughness: '2',
  });
  const table = (opts: { readonly mine?: readonly string[]; readonly active?: 0 | 1 } = {}) => {
    const b = scenario({ seats: 3 }).define(INTEGRANT.card.definition).define(golem);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(NAME);
    for (const card of opts.mine ?? []) b.seat(0).battlefield(card);
    b.seat(1).battlefield('Grizzly Bears', 'Giant Spider');
    b.seat(2).battlefield('Llanowar Elves');
    return b.at('precombatMain', { active: opts.active ?? 0, turn: 3 }).build();
  };

  test('each blocker of an artifact creature of yours gets -1/-1, once for each blocker, and it wears off', () => {
    const g = table({ mine: [golem.name] });
    g.advanceTo('declareAttackers');
    g.act(0).attack(golem.name, { player: 1 });
    g.advanceTo('declareBlockers');
    // Menace (CR 702.111b): two or more creatures block it.
    g.act(1).declareBlockers([
      { blocker: 'Grizzly Bears', attacker: golem.name },
      { blocker: 'Giant Spider', attacker: golem.name },
    ]);
    g.act(0).orderTriggers(0, 1);
    expect(g.state.stack).toHaveLength(2);
    g.passAll();
    g.expect.pt('Grizzly Bears', 1, 1);
    g.expect.pt('Giant Spider', 1, 3);
    g.passAll();
    g.act(0).defaultDamage();
    g.advanceTo('end');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt('Giant Spider', 2, 4);
    g.expect.invariants();
  });

  test('menace: one creature alone cannot block an artifact creature of yours', () => {
    const g = table({ mine: [golem.name] });
    g.advanceTo('declareAttackers');
    g.act(0).attack(golem.name, { player: 1 });
    g.advanceTo('declareBlockers');
    expect(
      g.act(1).try.declareBlockers([{ blocker: 'Giant Spider', attacker: golem.name }]).ok,
    ).toBe(false);
  });

  test('the Integrant itself has both abilities', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NAME, { player: 2 });
    g.advanceTo('declareBlockers');
    expect(g.act(2).try.declareBlockers([{ blocker: 'Llanowar Elves', attacker: NAME }]).ok).toBe(
      false,
    );
  });

  test('a creature that is not an artifact has neither: it can be blocked by one creature and nothing triggers', () => {
    const g = table({ mine: ['Typhoid Rats'] });
    g.advanceTo('declareAttackers');
    g.act(0).attack('Typhoid Rats', { player: 2 });
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([{ blocker: 'Llanowar Elves', attacker: 'Typhoid Rats' }]);
    expect(g.state.stack).toHaveLength(0);
    g.expect.pt('Llanowar Elves', 1, 1);
  });

  test('the artifact creatures of an opponent do not have it', () => {
    const b = scenario({ seats: 3 }).define(INTEGRANT.card.definition).define(golem);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(NAME, 'Giant Spider', 'Grizzly Bears');
    b.seat(1).battlefield(golem.name);
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    g.advanceTo('declareAttackers');
    g.act(1).attack(golem.name, { player: 0 });
    g.advanceTo('declareBlockers');
    // No menace: one blocker may block it, and nothing triggers.
    g.act(0).declareBlockers([{ blocker: 'Giant Spider', attacker: golem.name }]);
    expect(g.state.stack).toHaveLength(0);
    g.expect.pt('Giant Spider', 2, 4);
  });

  test('without the Integrant an artifact creature has neither', () => {
    const b = scenario({ seats: 3 }).define(golem);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(golem.name);
    b.seat(1).battlefield('Giant Spider');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(golem.name, { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'Giant Spider', attacker: golem.name }]);
    expect(g.state.stack).toHaveLength(0);
    g.expect.pt('Giant Spider', 2, 4);
  });
});
