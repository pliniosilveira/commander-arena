// Two turn-history wordings (swell deck, group C), read by the grammar from SYNTHETIC cards with the real Oracle wordings and played through applyAction on tables of three seats:
// - Caller of the Claw: "When ~ enters, create a 2/2 green Bear creature token for each nontoken creature put into your graveyard from the battlefield this turn." (CR 400.3: a card goes
//   to its owner's graveyard; CR 111.7: a token is no card; CR 608.2h: counted as the ability resolves).
// - Cobra Trap: "If a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled, you may pay {G} rather than pay ~'s mana cost."
//   (CR 118.9, 601.2b, 701.8a, 701.8b, 102.3). Rulings (2009-10-01, Scryfall, research only): only "destroy" counts, not an exile or a sacrifice an opponent's spell causes; the Trap may
//   always be cast for its mana cost.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 8 }, () => 'Forest');

/** The permanents on the battlefield, `tokens` only the tokens. */
const onBattlefield = (g: ScenarioGame, tokens = false) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && (!tokens || o.token !== null),
  );

const caller = parsed(
  'SYNTHETIC Claw Caller',
  'Creature — Bear',
  'Flash\nWhen ~ enters, create a 2/2 green Bear creature token for each nontoken creature put into your graveyard from the battlefield this turn.',
  { manaCost: '{2}{G}{G}', power: '3', toughness: '3', colors: ['G'] },
);
const sweep = parsed('SYNTHETIC Creature Sweep', 'Sorcery', 'Destroy all creatures.', {
  manaCost: '{0}',
  colors: [],
});
const tokens = parsed(
  'SYNTHETIC Squirrel Call',
  'Sorcery',
  'Create two 1/1 green Squirrel creature tokens.',
  { manaCost: '{0}', colors: [] },
);
const trap = parsed(
  'SYNTHETIC Cobra Trap',
  'Instant — Trap',
  "If a noncreature permanent under your control was destroyed this turn by a spell or ability an opponent controlled, you may pay {G} rather than pay ~'s mana cost.\nCreate four 1/1 green Snake creature tokens.",
  { manaCost: '{4}{G}{G}', colors: ['G'] },
);
const smash = parsed('SYNTHETIC Smash', 'Instant', 'Destroy target artifact.', {
  manaCost: '{0}',
  colors: [],
});
const banish = parsed('SYNTHETIC Banish', 'Instant', 'Exile target artifact.', {
  manaCost: '{0}',
  colors: [],
});
const crush = parsed('SYNTHETIC Crush', 'Instant', 'Destroy target creature.', {
  manaCost: '{0}',
  colors: [],
});

describe('Caller of the Claw', () => {
  test('reads the creatures put into your graveyard, tokens left out', () => {
    expect(validateCard(caller)).toEqual([]);
    const face = caller.faces[0];
    expect(JSON.stringify(face?.abilities)).toContain(
      '"count":{"kind":"diedThisTurn","controller":"any","types":["creature"],"token":false,"intoYourGraveyard":true}',
    );
  });

  test('two of your nontoken creatures and a token died: two Bears; the creatures of the opponents do not count', () => {
    const g = scenario({ seats: 3 })
      .define(caller)
      .define(sweep)
      .define(tokens)
      .seat(0)
      .library(...LIBRARY)
      .hand(caller.name, sweep.name, tokens.name)
      .battlefield('Grizzly Bears', 'Llanowar Elves', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', 'Llanowar Elves')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(tokens.name, { pay: true });
    g.passAll();
    g.act(0).cast(sweep.name, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })).toHaveLength(0);
    expect(g.find({ name: 'Llanowar Elves', zone: 'battlefield' })).toHaveLength(0);
    expect(onBattlefield(g, true)).toHaveLength(0);
    g.act(0).cast(caller.name, { pay: true });
    g.passAll();
    g.expect.zone(caller.name, 'battlefield', { seat: 0 });
    expect(onBattlefield(g, true)).toHaveLength(2);
    g.expect.invariants();
  });

  test('cast at the end of the turn of an opponent whose creatures died: none', () => {
    const g = scenario({ seats: 3 })
      .define(caller)
      .define(crush)
      .seat(0)
      .library(...LIBRARY)
      .hand(caller.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .hand(crush.name)
      .battlefield('Grizzly Bears')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(crush.name, {
      targets: [{ name: 'Grizzly Bears', zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(caller.name, { pay: true });
    g.passAll();
    g.expect.zone(caller.name, 'battlefield', { seat: 0 });
    expect(onBattlefield(g, true)).toHaveLength(0);
  });
});

/** Three seats; seat 0 is active with the Trap, one Forest, a Sol Ring and a Grizzly Bears; seat 1 has the priority with the removal. */
const trapTable = (forests = 1): ScenarioGame =>
  scenario({ seats: 3 })
    .define(trap)
    .define(smash)
    .define(banish)
    .define(crush)
    .seat(0)
    .library(...LIBRARY)
    .hand(trap.name)
    .battlefield('Sol Ring', 'Grizzly Bears')
    .battlefield('Forest', { count: forests })
    .seat(1)
    .library(...LIBRARY)
    .hand(smash.name, banish.name, crush.name)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3, priority: 1 })
    .build();

describe('Cobra Trap', () => {
  test('reads the alternative cost with the condition', () => {
    expect(validateCard(trap)).toEqual([]);
    expect(trap.faces[0]?.alternativeCosts).toEqual([
      {
        kind: 'payMana',
        cost: [{ kind: 'mana', symbols: ['G'] }],
        condition: { kind: 'destroyedThisTurn', notTypes: ['creature'] },
      },
    ]);
  });

  test("an opponent's spell destroyed your artifact: cast for {G}, four Snakes", () => {
    const g = trapTable();
    g.act(1).cast(smash.name, { targets: [{ name: 'Sol Ring', zone: 'battlefield' }], pay: true });
    g.passAll();
    g.expect.legal(0, { cast: trap.name, alternative: 'payMana' });
    g.act(0).cast(trap.name, { alternative: 'payMana', pay: true });
    g.passAll();
    expect(onBattlefield(g, true)).toHaveLength(4);
    g.expect.invariants();
  });

  test("an opponent's spell destroyed your creature, or exiled your artifact: not offered", () => {
    const g = trapTable();
    g.act(1).cast(crush.name, {
      targets: [{ name: 'Grizzly Bears', zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    expect(g.act(0).try.cast(trap.name, { alternative: 'payMana' }).ok).toBe(false);
    const h = trapTable();
    h.act(1).cast(banish.name, { targets: [{ name: 'Sol Ring', zone: 'battlefield' }], pay: true });
    h.passAll();
    expect(h.act(0).try.cast(trap.name, { alternative: 'payMana' }).ok).toBe(false);
  });

  test('the mana cost can always be paid', () => {
    const g = trapTable(6);
    g.act(1).cast(smash.name, { targets: [{ name: 'Sol Ring', zone: 'battlefield' }], pay: true });
    g.passAll();
    g.act(0).cast(trap.name, { pay: true });
    g.passAll();
    expect(onBattlefield(g, true)).toHaveLength(4);
  });
});
