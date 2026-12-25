// The Heavenly Inferno deck, group C: the REAL cards of the golden corpus read through the grammar only and played through applyAction, three seats where an opponent matters.
// Radiance (CR 105.1, 105.2c, 608.2b, 608.2c), "attacking that opponent" (CR 508.4, 508.4a), a random card of a target opponent's graveyard (CR 608.2c, 110.2a) and "no creatures
// are on the battlefield" (CR 603.4). Stand-ins are SYNTHETIC (named so), with invented power and toughness.
import { readFileSync } from 'node:fs';
import { type Action, type CardDefinition, type GameState, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const BATHE = real('Bathe in Light');
const BEAM = real('Cleansing Beam');
const PYRO = real('Pyrohemia');
const KAALIA = real('Kaalia of the Vast');
const TARIEL = real('Tariel, Reckoner of Souls');

const creature = (name: string, manaCost: string, extra: Record<string, string> = {}) =>
  parsed(name, 'Creature — Beast', '', { manaCost, power: '3', toughness: '5', ...extra });
const GRUUL = creature('SYNTHETIC Gruul Beast', '{R}{G}');
const RED = creature('SYNTHETIC Red Beast', '{R}');
const GREEN = creature('SYNTHETIC Green Beast', '{G}');
const BLUE = creature('SYNTHETIC Blue Beast', '{U}');
const GOLEM = creature('SYNTHETIC Golem', '{3}');
const GOLEM_B = creature('SYNTHETIC Golem B', '{3}');
const KILL = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', { manaCost: '{1}' });
const ANGEL = parsed('SYNTHETIC Angel', 'Creature — Angel', '', {
  manaCost: '{3}',
  power: '4',
  toughness: '4',
});
const DRAGON = parsed(
  'SYNTHETIC Dragon',
  'Creature — Dragon',
  'Whenever this creature attacks, you gain 5 life.',
  {
    manaCost: '{3}',
    power: '4',
    toughness: '4',
  },
);
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 30 }, () => 'Island');

function settle(g: {
  state: GameState;
  passAll(): unknown;
  legalActions(seat: 0 | 1 | 2): readonly Action[];
  choose(seat: 0 | 1 | 2, action: Action): unknown;
}) {
  for (let i = 0; i < 24; i += 1) {
    const d = g.state.pending;
    if (d !== null && d.kind === 'orderTriggers') {
      g.choose(d.seat as 0, g.legalActions(d.seat as 0)[0] as Action);
    } else if (d?.kind === 'priority' && g.state.stack.length > 0) g.passAll();
    else break;
  }
}

const onBattlefield = (state: GameState): string[] =>
  getView(state, 0).battlefield.map((o) => o.name);
const damageOn = (state: GameState, name: string): number =>
  getView(state, 0).battlefield.find((o) => o.name === name)?.damage ?? -1;

const radianceGame = (spell: CardDefinition) =>
  scenario({ seats: 3 })
    .define(spell)
    .define(GRUUL)
    .define(RED)
    .define(GREEN)
    .define(BLUE)
    .define(GOLEM)
    .define(GOLEM_B)
    .define(KILL)
    .seat(0)
    .hand(spell.name)
    .battlefield(GRUUL.name)
    .battlefield('Plains', { count: 2 })
    .battlefield('Mountain', { count: 5 })
    .library(...FILLER)
    .seat(1)
    .hand(KILL.name)
    .battlefield(RED.name)
    .battlefield(GOLEM.name)
    .battlefield('Island')
    .library(...FILLER)
    .seat(2)
    .battlefield(GREEN.name)
    .battlefield(BLUE.name)
    .battlefield(GOLEM_B.name)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();

describe('Cleansing Beam (radiance damage)', () => {
  test('2 damage to the target and each other creature sharing a color with it, whoever controls it', () => {
    const g = radianceGame(BEAM);
    g.act(0).cast(BEAM.name, { pay: true, targets: [GRUUL.name] });
    settle(g);
    expect(damageOn(g.state, GRUUL.name)).toBe(2);
    expect(damageOn(g.state, RED.name)).toBe(2);
    expect(damageOn(g.state, GREEN.name)).toBe(2);
    expect(damageOn(g.state, BLUE.name)).toBe(0);
    expect(damageOn(g.state, GOLEM.name)).toBe(0);
    g.expect.invariants();
  });

  test('a colorless target shares a color with nothing: only it is dealt damage', () => {
    const g = radianceGame(BEAM);
    g.act(0).cast(BEAM.name, { pay: true, targets: [GOLEM.name] });
    settle(g);
    expect(damageOn(g.state, GOLEM.name)).toBe(2);
    expect(damageOn(g.state, GOLEM_B.name)).toBe(0);
    expect(damageOn(g.state, RED.name)).toBe(0);
  });

  test('the target gone before it resolves: nothing happens to the others (CR 608.2b)', () => {
    const g = radianceGame(BEAM);
    g.act(0).cast(BEAM.name, { pay: true, targets: [GRUUL.name] });
    g.act(0).pass();
    g.act(1).cast(KILL.name, { pay: true, targets: [GRUUL.name] });
    settle(g);
    expect(onBattlefield(g.state)).not.toContain(GRUUL.name);
    expect(damageOn(g.state, RED.name)).toBe(0);
    expect(damageOn(g.state, GREEN.name)).toBe(0);
  });
});

describe('Bathe in Light (radiance protection)', () => {
  const SWEEP = parsed(
    'SYNTHETIC Red Sweep',
    'Sorcery',
    'SYNTHETIC Red Sweep deals 1 damage to each creature.',
    {
      manaCost: '{R}',
    },
  );

  const bathe = (target: string) => {
    const g = scenario({ seats: 3 })
      .define(BATHE)
      .define(SWEEP)
      .define(GRUUL)
      .define(RED)
      .define(GREEN)
      .define(BLUE)
      .define(GOLEM)
      .seat(0)
      .hand(BATHE.name, SWEEP.name)
      .battlefield(GRUUL.name)
      .battlefield('Plains', { count: 2 })
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .battlefield(RED.name)
      .battlefield(GOLEM.name)
      .library(...FILLER)
      .seat(2)
      .battlefield(GREEN.name)
      .battlefield(BLUE.name)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BATHE.name, { pay: true, targets: [target] });
    settle(g);
    g.act(0).chooseOption('R');
    g.act(0).cast(SWEEP.name, { pay: true });
    settle(g);
    return g;
  };

  test('protection from the chosen color for the target and the creatures sharing a color with it (CR 702.16)', () => {
    const g = bathe(GRUUL.name);
    for (const name of [GRUUL.name, RED.name, GREEN.name])
      expect(damageOn(g.state, name), name).toBe(0);
    for (const name of [BLUE.name, GOLEM.name]) expect(damageOn(g.state, name), name).toBe(1);
    g.expect.invariants();
  });

  test('a colorless target alone gains it', () => {
    const g = bathe(GOLEM.name);
    expect(damageOn(g.state, GOLEM.name)).toBe(0);
    expect(damageOn(g.state, RED.name)).toBe(1);
  });
});

describe('Pyrohemia', () => {
  const game = (creatures: readonly string[]) => {
    const b = scenario({ seats: 3 })
      .define(PYRO)
      .define(BEAR)
      .seat(0)
      .battlefield(PYRO.name)
      .battlefield('Mountain', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);
    for (const c of creatures) b.seat(2).battlefield(c);
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('{R}: 1 damage to each creature and each player', () => {
    const g = game([BEAR.name]);
    const life = g.state.seats.map((s) => s.life);
    g.act(0).activate(PYRO.name, { pay: true });
    settle(g);
    expect(g.state.seats.map((s) => s.life)).toEqual(life.map((l) => l - 1));
    expect(damageOn(g.state, BEAR.name)).toBe(1);
  });

  test('sacrificed at the end step only when no creature is on the battlefield', () => {
    const kept = game([BEAR.name]);
    kept.advanceTo('end');
    settle(kept);
    expect(onBattlefield(kept.state)).toContain(PYRO.name);
    const gone = game([]);
    gone.advanceTo('end');
    settle(gone);
    expect(onBattlefield(gone.state)).not.toContain(PYRO.name);
    gone.expect.invariants();
  });
});

describe('Kaalia of the Vast', () => {
  const PW = parsed(
    'SYNTHETIC Walker',
    'Legendary Planeswalker — SYNTHETIC',
    '+1: You gain 1 life.',
    {
      manaCost: '{3}',
      loyalty: '3',
    },
  );
  const LOSE = parsed('SYNTHETIC Doom', 'Instant', 'Target player loses the game.', {
    manaCost: '{1}',
  });
  const game = (hand: readonly string[]) => {
    const g = scenario({ seats: 3 })
      .define(KAALIA)
      .define(ANGEL)
      .define(DRAGON)
      .define(BEAR)
      .define(PW)
      .define(LOSE)
      .define(KILL)
      .seat(0)
      .hand(...hand)
      .battlefield(KAALIA.name, { label: 'kaalia' })
      .library(...FILLER)
      .seat(1)
      .battlefield(PW.name)
      .library(...FILLER)
      .seat(2)
      .hand(LOSE.name, KILL.name)
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  };
  const attackSeat2 = (g: ReturnType<typeof game>) =>
    g.act(0).declareAttackers([{ attacker: 'kaalia', target: { player: 2 } }]);
  const attackers = (state: GameState) =>
    (state.combat?.attackers ?? []).map((a) => [state.objects[a.object]?.card, a.target]);

  test('puts an Angel from hand tapped and attacking the opponent attacked, with no attack trigger of its own (CR 508.4)', () => {
    const g = game([DRAGON.name, ANGEL.name, BEAR.name]);
    const life = g.state.seats[0]?.life ?? 0;
    attackSeat2(g);
    g.passAll();
    g.act(0).accept();
    // Only an Angel, Demon or Dragon creature card is offered.
    expect(() => g.act(0).chooseCards(BEAR.name)).toThrow();
    g.act(0).chooseCards(DRAGON.name);
    const dragon = getView(g.state, 0).battlefield.find((o) => o.name === DRAGON.name);
    expect(dragon?.tapped).toBe(true);
    expect(g.state.combat?.attackers).toHaveLength(2);
    expect(attackers(g.state).map(([, t]) => t)).toEqual([
      { kind: 'player', seat: 2 },
      { kind: 'player', seat: 2 },
    ]);
    // The Dragon was never declared: "whenever this creature attacks" does not trigger.
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.seats[0]?.life).toBe(life);
    g.expect.invariants();
  });

  test('Kaalia gone before the ability resolves: the creature still attacks the opponent she attacked', () => {
    const g = game([ANGEL.name]);
    attackSeat2(g);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(KILL.name, { pay: true, targets: ['kaalia'] });
    g.passAll();
    g.passAll();
    g.act(0).accept();
    expect(onBattlefield(g.state)).not.toContain(KAALIA.name);
    const angel = getView(g.state, 0).battlefield.find((o) => o.name === ANGEL.name);
    const entry = g.state.combat?.attackers.find((e) => e.object === angel?.id);
    expect(entry?.target).toEqual({ kind: 'player', seat: 2 });
    g.expect.invariants();
  });

  test('a planeswalker attacked does not trigger it', () => {
    const g = game([ANGEL.name]);
    g.act(0).declareAttackers([{ attacker: 'kaalia', target: PW.name }]);
    expect(g.state.stack).toHaveLength(0);
  });

  test('the opponent attacked left the game: the creature enters tapped and not attacking', () => {
    const g = game([ANGEL.name]);
    attackSeat2(g);
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(LOSE.name, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.passAll();
    g.act(0).accept();
    const angel = getView(g.state, 0).battlefield.find((o) => o.name === ANGEL.name);
    expect(angel?.tapped).toBe(true);
    expect(g.state.combat?.attackers.map((a) => g.state.objects[a.object]?.id)).not.toContain(
      angel?.id,
    );
    g.expect.invariants();
  });

  test('"you may": declined, nothing is put', () => {
    const g = game([ANGEL.name]);
    attackSeat2(g);
    g.passAll();
    g.act(0).decline();
    expect(onBattlefield(g.state)).not.toContain(ANGEL.name);
  });
});

describe('Tariel, Reckoner of Souls', () => {
  const game = (yard: readonly string[]) =>
    scenario({ seats: 3 })
      .define(TARIEL)
      .define(BEAR)
      .define(ANGEL)
      .seat(0)
      .battlefield(TARIEL.name)
      .library(...FILLER)
      .seat(1)
      .graveyard(ANGEL.name)
      .library(...FILLER)
      .seat(2)
      .graveyard(...yard)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const activate = (g: ReturnType<typeof game>) => {
    g.act(0).activate(TARIEL.name, { targets: [{ player: 2 }] });
    settle(g);
  };

  test('a creature card of the target opponent’s graveyard enters under your control; other cards are not picked', () => {
    const g = game(['Forest', BEAR.name, 'Mountain']);
    activate(g);
    const bear = getView(g.state, 0).battlefield.find((o) => o.name === BEAR.name);
    expect(bear?.controller).toBe(0);
    expect(g.state.seats[2]?.graveyard).toHaveLength(2);
    expect(g.state.seats[1]?.graveyard).toHaveLength(1);
    g.expect.invariants();
  });

  test('no creature card there: nothing happens', () => {
    const g = game(['Forest']);
    activate(g);
    expect(onBattlefield(g.state)).toEqual([TARIEL.name]);
  });
});
