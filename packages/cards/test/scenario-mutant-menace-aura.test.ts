// Mutant Menace deck (issue 123), the cards that need an Aura and a Saga: the REAL Oracle text of Harold and Bob, First Numens and Vault 87: Forced Evolution (the corpus's golden.jsonl)
// goes through the grammar with no override and is played through applyAction. Pins: CR 303.4f and 303.4g (an Aura that enters by an effect chooses what it enchants, or stays where it is),
// CR 613.1d and 613.1f (an Aura enchantment with only the abilities the effect gives), CR 603.4 (the intervening "if it was a creature"), CR 611.2b ("for as long as you control this Saga"),
// CR 611.2c, 608.2b (a target that is a legal one when the ability is put on the stack and when it resolves), CR 714.2b (chapters).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Island');
const HAROLD = 'Harold and Bob, First Numens';
const VAULT = 'Vault 87: Forced Evolution';

describe('Harold and Bob, First Numens: "When ~ dies, if it was a creature, return it to the battlefield. It\'s an Aura enchantment with enchant Forest you control ..."', () => {
  const harold = real(HAROLD);
  const bolt = 'Lightning Bolt';

  const board = (options: { forests?: number; plains?: number; pool?: string } = {}) => {
    const b = scenario({ seats: 2 }).define(harold);
    for (const seat of [0, 1]) b.seat(seat).library(...FILLER);
    b.seat(0)
      .pool(options.pool ?? 'R')
      .hand(bolt)
      .battlefield(HAROLD, { label: 'harold' });
    for (let i = 0; i < (options.forests ?? 1); i += 1)
      b.battlefield('Forest', { label: `forest${i}` });
    for (let i = 0; i < (options.plains ?? 0); i += 1)
      b.battlefield('Plains', { label: `plains${i}` });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const kill = (g: ScenarioGame) => {
    g.act(0).cast(bolt, { pay: true, targets: ['harold'] });
    g.passAll();
  };

  test('it returns as an Aura on the Forest: Aura enchantment, legendary and green still, no creature types, none of its other abilities', () => {
    const g = board();
    g.expect.derived('harold', { types: ['creature'], keywords: ['reach', 'vigilance'] });
    kill(g);
    g.expect.zone(HAROLD, 'battlefield', { seat: 0 });
    g.expect.attached(HAROLD, 'forest0');
    g.expect.derived(HAROLD, {
      types: ['enchantment'],
      supertypes: ['legendary'],
      subtypes: ['Aura'],
      colors: ['G'],
      keywords: ['enchant'],
    });
    // It is no creature any more (CR 613.1d): no Bolt target, so the board has no creature left but none was needed.
    g.expect.noObject('SYNTHETIC nothing');
    g.expect.invariants();
  });

  test('the enchanted Forest has "{T}: Add three mana of any one color. You get two rad counters." and the other Forest does not', () => {
    const g = board({ forests: 2 });
    kill(g);
    g.act(0).choosePermanents('forest0');
    g.act(0).tapForMana('forest1');
    g.expect.pool(0, 'G');
    expect(g.state.seats[0]?.rad ?? 0).toBe(0);
    g.act(0).tapForMana('forest0', { ability: 1, color: 'U' });
    g.expect.pool(0, 'GUUU');
    expect(g.state.seats[0]?.rad ?? 0).toBe(2);
    g.expect.tapped('forest0', true);
  });

  test('with two Forests its controller chooses which one it enchants (CR 303.4f)', () => {
    const g = board({ forests: 2 });
    kill(g);
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents('forest1');
    g.expect.attached(HAROLD, 'forest1');
  });

  test('a land that is not a Forest is no host: with only a Plains it stays in the graveyard (CR 303.4g)', () => {
    const g = board({ forests: 0, plains: 1 });
    kill(g);
    g.expect.zone(HAROLD, 'graveyard', { seat: 0 });
  });

  test('when the Forest leaves the battlefield the Aura goes to the graveyard and does not return: it is no creature and has no abilities (CR 303.4c)', () => {
    const sweep = parsed('SYNTHETIC Land Sweep', 'Sorcery', 'Destroy target land.', {
      manaCost: '{R}',
      colors: ['R'],
    });
    const b = scenario({ seats: 2 }).define(harold).define(sweep);
    for (const seat of [0, 1]) b.seat(seat).library(...FILLER);
    b.seat(0)
      .pool('RR')
      .hand(bolt, sweep.name)
      .battlefield(HAROLD, { label: 'harold' })
      .battlefield('Forest', { label: 'forest' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    kill(g);
    g.act(0).cast(sweep.name, { pay: true, targets: ['forest'] });
    g.passAll();
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.zone(HAROLD, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test("a creature its controller does not own: it returns under the controller's control and enchants a Forest they control, whoever owns the card", () => {
    const b = scenario({ seats: 2 }).define(harold);
    for (const seat of [0, 1]) b.seat(seat).library(...FILLER);
    b.seat(0).pool('R').hand(bolt).battlefield('Forest', { label: 'mine' });
    b.seat(1)
      .battlefield(HAROLD, { label: 'harold', controller: 0 })
      .battlefield('Forest', { label: 'theirs' });
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    kill(g);
    g.expect.attached(HAROLD, 'mine');
    expect(g.object(HAROLD).controller).toBe(0);
    expect(g.object(HAROLD).owner).toBe(1);
  });
});

describe('Vault 87: Forced Evolution (a Saga, CR 714)', () => {
  const vault = real(VAULT);
  const BEARS = 'Grizzly Bears';
  const MUTIE = parsed('SYNTHETIC Mutie', 'Creature — Mutant', '', {
    manaCost: '{1}',
    power: '5',
    toughness: '5',
  });

  const cast = (options: { mutantOnTheirs?: boolean } = {}) => {
    const b = scenario({ seats: 2 }).define(vault).define(MUTIE);
    for (const seat of [0, 1]) b.seat(seat).library(...FILLER);
    b.seat(0).pool('GGGUU').hand(VAULT);
    b.seat(1)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Giant Spider', { label: 'spider' });
    if (options.mutantOnTheirs === true) b.battlefield(MUTIE.name, { label: 'mutie' });
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('chapter I: gain control of target non-Mutant creature for as long as you control the Saga; a Mutant is no target', () => {
    const g = cast({ mutantOnTheirs: true });
    g.act(0).cast(VAULT, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    expect(d.specs[0]?.legal).toHaveLength(2);
    expect(() => g.act(0).chooseTargets('mutie')).toThrow(/rejected/);
    g.act(0).chooseTargets('bears');
    g.passAll();
    // It is still seat 1's card, and it is on seat 0's side of the battlefield now.
    expect(g.object('bears').owner).toBe(1);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('chapter II: a +1/+1 counter on a creature you control, and it becomes a Mutant in addition to its other types', () => {
    const b = scenario({ seats: 2 }).define(vault);
    for (const seat of [0, 1]) b.seat(seat).library(...FILLER);
    b.seat(0)
      .battlefield(VAULT, { counters: { lore: 1 } })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Giant Spider', { label: 'spider' });
    const g = b.at('upkeep', { active: 0, turn: 3 }).build();
    g.advanceTo('precombatMain');
    g.act(0).chooseTargets('bears');
    g.passAll();
    g.expect.counters('bears', { '+1/+1': 1 });
    g.expect.pt('bears', 3, 3);
    g.expect.derived('bears', { types: ['creature'], subtypes: ['Bear', 'Mutant'] });
  });

  test('chapter II on the creature chapter I took: the control effect goes on although it is a Mutant now (CR 611.2b)', () => {
    const g = cast();
    g.act(0).cast(VAULT, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears');
    g.passAll();
    g.advanceTo('precombatMain', { turn: 5 });
    // Seat 0 controls one creature, the stolen Bears: they are the only target.
    g.passAll();
    g.expect.derived('bears', { subtypes: ['Bear', 'Mutant'] });
    g.expect.counters('bears', { '+1/+1': 1 });
    // Still seat 0's although it is a Mutant now: the target only had to be a non-Mutant as chapter I was put on the stack and resolved.
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('if the Saga leaves the battlefield before chapter I resolves, nothing is gained (CR 611.2b)', () => {
    const lift = parsed(
      'SYNTHETIC Lift',
      'Instant',
      "Return target enchantment to its owner's hand.",
      { manaCost: '{U}', colors: ['U'] },
    );
    const b = scenario({ seats: 2 }).define(vault).define(lift);
    for (const seat of [0, 1]) b.seat(seat).library(...FILLER);
    b.seat(0).pool('GGGUU').hand(VAULT);
    b.seat(1)
      .pool('U')
      .hand(lift.name)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield('Giant Spider');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(VAULT, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears');
    g.act(0).pass();
    g.act(1).cast(lift.name, { pay: true, targets: [VAULT] });
    g.passAll();
    g.expect.zone(VAULT, 'hand', { seat: 0 });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('the control ends when the Saga is sacrificed after chapter III (CR 611.2b, 714.4)', () => {
    const g = cast();
    g.act(0).cast(VAULT, { pay: true });
    g.passAll();
    g.act(0).chooseTargets('bears');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.advanceTo('precombatMain', { turn: 5 });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 7 });
    g.passAll();
    g.expect.zone(VAULT, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('chapter III: draw cards equal to the greatest power among Mutants you control', () => {
    const b = scenario({ seats: 2 }).define(vault).define(MUTIE);
    for (const seat of [0, 1]) b.seat(seat).library(...FILLER);
    b.seat(0)
      .battlefield(VAULT, { counters: { lore: 2 } })
      .battlefield(MUTIE.name)
      .battlefield(BEARS);
    const g = b.at('upkeep', { active: 0, turn: 3 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    // The Mutant has power 5, the Bears are no Mutant: five cards (and the turn's draw).
    g.expect.handSize(0, 6);
    g.expect.zone(VAULT, 'graveyard', { seat: 0 });
  });

  test('chapter III with no Mutant draws nothing', () => {
    const b = scenario({ seats: 2 }).define(vault);
    for (const seat of [0, 1]) b.seat(seat).library(...FILLER);
    b.seat(0)
      .battlefield(VAULT, { counters: { lore: 2 } })
      .battlefield(BEARS);
    const g = b.at('upkeep', { active: 0, turn: 3 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.handSize(0, 1);
  });
});
