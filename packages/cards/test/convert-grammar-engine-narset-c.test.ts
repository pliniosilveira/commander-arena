// Narset deck, group C (issue 1149): the REAL card data (the corpus's golden.jsonl) goes through the importer with no override and is played through applyAction in an engine scenario.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const FILLER = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest'];

describe('Monastery Messenger', () => {
  const messenger: CardDefinition = real('Monastery Messenger');

  test('the enters trigger targets up to one noncreature, nonland card of your graveyard and puts it on top of your library (CR 115.2, 205.2a, 401.3)', () => {
    expect(messenger.faces[0]?.abilities.at(-1)).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [
        {
          what: {
            kind: 'object',
            filter: { zone: 'graveyard', notTypes: ['creature', 'land'], controller: 'you' },
          },
          min: 0,
          max: 1,
        },
      ],
      effect: { kind: 'moveToZone', to: 'library', position: 'top' },
    });
  });

  const table = () =>
    scenario({ seats: 3 })
      .define(messenger)
      .seat(0)
      .hand(messenger.name)
      .battlefield('Island', 'Mountain', 'Plains', 'Island', 'Mountain', 'Plains')
      .graveyard('Lightning Bolt', { label: 'bolt' })
      .graveyard('Grizzly Bears', 'Forest')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .graveyard('Lightning Bolt', { label: 'their-bolt' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the instant card goes on top of your library; a creature card, a land card and an opponent card are not legal targets', () => {
    const g = table();
    g.act(0).cast(messenger.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('targets');
    expect(() => g.act(0).chooseTargets({ name: 'Grizzly Bears', zone: 'graveyard' })).toThrow();
    expect(() => g.act(0).chooseTargets({ name: 'Forest', zone: 'graveyard' })).toThrow();
    expect(() => g.act(0).chooseTargets('their-bolt')).toThrow();
    g.act(0).chooseTargets('bolt');
    g.passAll();
    expect(g.state.seats[0]?.library[0]).toBe(g.id('bolt'));
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    expect(g.state.seats[1]?.graveyard).toEqual([g.id('their-bolt')]);
    g.expect.invariants();
  });

  test('up to one: no target at all, and nothing moves', () => {
    const g = table();
    g.act(0).cast(messenger.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    expect(g.state.seats[0]?.graveyard).toContain(g.id('bolt'));
    g.expect.librarySize(0, FILLER.length);
    g.expect.invariants();
  });
});

describe("Narset's Rebuke", () => {
  const rebuke: CardDefinition = real("Narset's Rebuke");

  test('the damage, the replacement of the target and the mana are one spell (CR 614.1a, 106.1)', () => {
    expect(rebuke.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'dealDamage', amount: 5, to: { kind: 'target', id: 't1' } },
        { kind: 'exileIfDiesThisTurn', objects: { kind: 'target', id: 't1' } },
        { kind: 'addMana', mana: { kind: 'fixed', mana: ['U', 'R', 'W'] } },
      ],
    });
  });

  const table = (target: string) =>
    scenario({ seats: 3 })
      .define(rebuke)
      .seat(0)
      .hand(rebuke.name, 'Lightning Bolt')
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .battlefield(target, { label: 'victim' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('a creature the 5 damage kills is exiled instead of dying, and {U}{R}{W} is added', () => {
    const g = table('Grizzly Bears');
    g.act(0).cast(rebuke.name, { targets: ['victim'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 1 });
    g.expect.pool(0, { U: 1, R: 1, W: 1 });
    g.expect.invariants();
  });

  test('a creature that survives the damage and dies later this turn is exiled too (CR 614.1a)', () => {
    const g = table('Wall of Stone');
    g.act(0).cast(rebuke.name, { targets: ['victim'], pay: true });
    g.passAll();
    g.expect.zone('Wall of Stone', 'battlefield', { seat: 1 });
    g.expect.damage('victim', 5);
    g.act(0).cast('Lightning Bolt', { targets: ['victim'], pay: true });
    g.passAll();
    g.expect.zone('Wall of Stone', 'exile', { seat: 1 });
    g.expect.invariants();
  });
});

describe('New Way Forward (CR 609.7a, 615.8, 603.12)', () => {
  const way: CardDefinition = real('New Way Forward');
  const BOLT = 'Lightning Bolt';
  const LIBRARY = Array.from({ length: 10 }, () => 'Island');

  test('a source is chosen, then a shield for its next damage to you whose additional effect is a triggered ability', () => {
    expect(validateCard(way)).toEqual([]);
    expect(way.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseObjects',
          id: 'source',
          filter: {},
          count: 1,
          exactly: true,
          damageSource: true,
        },
        {
          kind: 'preventDamage',
          scope: 'all',
          amount: 'all',
          to: { kind: 'you' },
          by: { kind: 'chosen', id: 'source' },
          once: true,
          whenPrevented: {
            effect: {
              kind: 'sequence',
              effects: [
                {
                  kind: 'dealDamage',
                  amount: { kind: 'triggerDamage' },
                  to: { kind: 'triggerPlayer' },
                },
                { kind: 'draw', player: { kind: 'you' }, count: { kind: 'triggerDamage' } },
              ],
            },
          },
          duration: 'untilEndOfTurn',
        },
      ],
    });
  });

  /** Seat 0 has Bears and a Bolt, seat 1 has New Way Forward, seats 2 and 3 a Bolt each. */
  const game = (): ScenarioGame =>
    scenario({ seats: 4 })
      .define(way)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Island', 'Mountain', 'Plains', 'Plains', 'Plains')
      .hand(way.name)
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .hand(BOLT)
      .seat(3)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the Bolt of another opponent is chosen on the stack: its 3 damage is prevented, that opponent is dealt 3 and the controller draws 3', () => {
    const g = game();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(BOLT, { pay: true, targets: [{ player: 1 }] });
    g.act(2).pass();
    g.act(3).pass();
    g.act(0).pass();
    g.act(1).cast(way.name, { pay: true });
    g.passAll();
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 2 });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(2, 37);
    g.expect.life(0, 40);
    g.expect.life(3, 40);
    g.expect.handSize(1, 3);
    g.expect.invariants();
  });

  test('a creature chosen: its combat damage to you is prevented, its controller is dealt 2, you draw 2; the shield is then used up', () => {
    const g = game();
    g.act(0).pass();
    g.act(1).cast(way.name, { pay: true });
    g.passAll();
    g.act(1).choosePermanents('bears');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') g.act(d.seat).declareBlockers([]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.life(0, 38);
    g.expect.handSize(1, 2);
    g.expect.invariants();
  });
});
