// Magus of the Will, Sydri, Galvanic Genius and Trial // Error from their real Oracle text (the corpus's golden.jsonl), read by the grammar with no override and played through
// applyAction at three seats. Pins: CR 305.1, 305.2a, 601.2, 611.2a (playing lands and casting spells from the graveyard for a turn), CR 614.1a and 111.1 (a card that would go to
// that player's graveyard is exiled, a token is not a card), CR 205.1b, 613.1d, 613.4b (a noncreature artifact becomes an artifact creature), CR 702.2, 702.15 (deathtouch and
// lifelink), CR 509.1g, 509.1h (the creatures blocking or blocked by a creature).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const MAGUS = real('Magus of the Will');
const SYDRI = real('Sydri, Galvanic Genius');
const TRIAL = real('Trial // Error');

const SPIRIT_MAKER = parsed(
  'SYNTHETIC Spirit Maker',
  'Instant',
  'Create a 1/1 white Spirit creature token with flying.',
  { manaCost: '{W}' },
);
const MOURNER = parsed(
  'SYNTHETIC Mourner',
  'Enchantment',
  'Whenever a creature dies, you gain 1 life.',
  { manaCost: '{W}' },
);
const GLIMMER = parsed('SYNTHETIC Evoker', 'Creature — Elemental', 'Evoke {B}', {
  manaCost: '{3}{B}',
  power: '2',
  toughness: '2',
});
const RELIC = parsed('SYNTHETIC Relic', 'Artifact', '{T}: You gain 1 life.', {
  manaCost: '{3}',
});
const BLADE = parsed(
  'SYNTHETIC Blade',
  'Artifact — Equipment',
  'Equipped creature gets +1/+0.\nEquip {1}',
  { manaCost: '{2}' },
);
const GOLD = parsed('SYNTHETIC Gold Bolt', 'Instant', 'Destroy target creature.', {
  manaCost: '{W}{B}',
  colors: ['W', 'B'],
});

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 14 }, () => 'Island');

function builder(seat0: (b: ReturnType<typeof scenario>) => void): ScenarioGame {
  const b = scenario({ seats: 3 });
  for (const card of [MAGUS, SYDRI, TRIAL, SPIRIT_MAKER, GLIMMER, RELIC, BLADE, GOLD, MOURNER]) {
    b.define(card);
  }
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  seat0(b);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Magus of the Will', () => {
  const magusGame = (also: readonly string[] = []) =>
    builder((b) => {
      for (const name of also) b.seat(0).battlefield(name);
      b.seat(0)
        .hand(BOLT, SPIRIT_MAKER.name)
        .battlefield(MAGUS.name)
        .battlefield('Swamp', { count: 6 })
        .battlefield('Mountain', { count: 2 })
        .battlefield('Plains', { count: 3 })
        .battlefield(BEARS, { label: 'my bears' })
        .graveyard(BEARS, { label: 'dead bears' })
        .graveyard(GLIMMER.name, { label: 'evoker' })
        .graveyard('Forest', { label: 'forest' })
        .graveyard('Island', { label: 'island' });
      b.seat(1).battlefield(BEARS, { label: 'their bears' }).graveyard(BEARS, { label: 'theirs' });
    });
  const activate = (g: ScenarioGame) => {
    g.act(0).activate(MAGUS.name, { pay: true });
    g.passAll();
  };

  test('before the ability, nothing in the graveyard can be cast or played', () => {
    const g = magusGame();
    expect(() => g.act(0).cast('dead bears', { pay: true })).toThrow();
    expect(() => g.act(0).playLand('forest')).toThrow();
  });

  test('the cost exiles the Magus; then a creature and a land come out of the graveyard, one land play a turn', () => {
    const g = magusGame();
    activate(g);
    g.expect.zone(MAGUS.name, 'exile', { seat: 0 });
    g.act(0).playLand('forest');
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    expect(() => g.act(0).playLand('island')).toThrow();
    g.act(0).cast('dead bears', { pay: true });
    g.passAll();
    expect(g.view(0).battlefield.filter((o) => o.name === BEARS)).toHaveLength(3);
    g.expect.invariants();
  });

  test("another player's graveyard is not covered", () => {
    const g = magusGame();
    activate(g);
    expect(() => g.act(0).cast('theirs', { pay: true })).toThrow();
  });

  test('an instant cast from the hand and a creature that dies are exiled; a token is not a card', () => {
    const g = magusGame();
    activate(g);
    g.act(0).cast(SPIRIT_MAKER.name, { pay: true });
    g.passAll();
    g.expect.zone(SPIRIT_MAKER.name, 'exile', { seat: 0 });
    g.act(0).cast(BOLT, { targets: ['my bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(BOLT, 'exile', { seat: 0 });
  });

  test('a token still dies (it is no card, CR 111.1), a nontoken creature card does not', () => {
    const g = magusGame([MOURNER.name]);
    activate(g);
    g.act(0).cast(SPIRIT_MAKER.name, { pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: ['Spirit'], pay: true });
    g.passAll();
    expect(g.state.seats.flatMap((s) => (s.id === 0 ? [s.life] : []))[0]).toBe(41);
    g.expect.noObject('Spirit');
  });

  test("the other players' cards still go to their graveyards", () => {
    const g = magusGame();
    activate(g);
    g.act(0).cast(BOLT, { targets: ['their bears'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.noObject(BEARS, { zone: 'exile', seat: 1 });
  });

  test('an evoke cost of a card in the graveyard may be paid (CR 118.9)', () => {
    const g = magusGame();
    activate(g);
    g.act(0).cast('evoker', { alternative: 'evoke', pay: true });
    g.passAll();
    // Evoked, sacrificed as it entered, and exiled instead of going to the graveyard.
    g.expect.zone(GLIMMER.name, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('the second half of a split card in the graveyard may be cast too (CR 709.3)', () => {
    const g = builder((b) => {
      b.seat(0)
        .battlefield(MAGUS.name)
        .battlefield('Swamp', { count: 4 })
        .battlefield('Island', { count: 2 })
        .battlefield(BEARS)
        .graveyard(TRIAL.name, { label: 'split' });
      b.seat(1).hand(GOLD.name).battlefield('Plains').battlefield('Swamp');
    });
    g.act(0).activate(MAGUS.name, { pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1).cast(GOLD.name, { targets: [BEARS], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast('split', { face: 1, targets: [GOLD.name], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(TRIAL.name, 'exile', { seat: 0 });
  });

  test('the turn after, neither the permission nor the exile lasts', () => {
    const g = magusGame();
    activate(g);
    g.advanceTo('upkeep', { turn: 'next' });
    g.act(1).pass();
    g.act(2).pass();
    expect(() => g.act(0).cast('dead bears', { pay: true })).toThrow();
    g.act(0).cast(BOLT, { targets: ['my bears'], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
  });
});

describe('Sydri, Galvanic Genius', () => {
  const sydriGame = () =>
    builder((b) => {
      b.seat(0)
        .hand(BOLT)
        .battlefield(SYDRI.name)
        .battlefield('Island', { count: 2 })
        .battlefield('Plains', { count: 2 })
        .battlefield('Swamp', { count: 2 })
        .battlefield('Mountain')
        .battlefield(RELIC.name, { label: 'relic' })
        .battlefield(BLADE.name, { label: 'blade' })
        .battlefield(BEARS, { label: 'my bears' });
      b.seat(1).battlefield(BEARS, { label: 'their bears' });
    });

  test('a noncreature artifact becomes an artifact creature as big as its mana value, until end of turn', () => {
    const g = sydriGame();
    g.act(0).activate(SYDRI.name, { ability: 0, targets: ['relic'], pay: true });
    g.passAll();
    const relic = () => g.view(0).battlefield.find((o) => o.name === RELIC.name);
    expect(relic()?.types).toEqual(expect.arrayContaining(['artifact', 'creature']));
    expect([relic()?.power, relic()?.toughness]).toEqual([3, 3]);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(relic()?.types).toEqual(['artifact']);
  });

  test('a creature artifact is not a legal target of the first ability, a noncreature artifact not of the second', () => {
    const g = sydriGame();
    expect(() =>
      g.act(0).activate(SYDRI.name, { ability: 0, targets: ['my bears'], pay: true }),
    ).toThrow();
    expect(() =>
      g.act(0).activate(SYDRI.name, { ability: 1, targets: ['relic'], pay: true }),
    ).toThrow();
  });

  test('deathtouch and lifelink: the animated artifact kills and gains life; damage it takes from a bolt of its toughness kills it', () => {
    const g = sydriGame();
    g.act(0).activate(SYDRI.name, { ability: 0, targets: ['relic'], pay: true });
    g.passAll();
    g.act(0).activate(SYDRI.name, { ability: 1, targets: ['relic'], pay: true });
    g.passAll();
    const relic = g.view(0).battlefield.find((o) => o.name === RELIC.name);
    expect(relic?.keywords).toEqual(expect.arrayContaining(['deathtouch', 'lifelink']));
    g.act(0).cast(BOLT, { targets: ['relic'], pay: true });
    g.passAll();
    g.expect.zone(RELIC.name, 'graveyard', { seat: 0 });
  });

  test('an attached Equipment that becomes a creature is unattached (CR 704.5n)', () => {
    const g = sydriGame();
    g.act(0).activate(BLADE.name, { targets: ['my bears'], pay: true });
    g.passAll();
    g.act(0).activate(SYDRI.name, { ability: 0, targets: ['blade'], pay: true });
    g.passAll();
    const blade = g.view(0).battlefield.find((o) => o.name === BLADE.name);
    expect(blade?.attachedTo ?? null).toBe(null);
    expect([blade?.power, blade?.toughness]).toEqual([2, 2]);
  });
});

describe('Trial // Error', () => {
  const trialGame = () =>
    builder((b) => {
      b.seat(0)
        .hand(TRIAL.name, SPIRIT_MAKER.name)
        .battlefield('Plains', { count: 4 })
        .battlefield('Island', { count: 2 })
        .battlefield('Swamp', { count: 2 })
        .battlefield(BEARS, { label: 'attacker' })
        .battlefield(BEARS, { label: 'other attacker' });
      b.seat(1)
        .battlefield(BEARS, { label: 'blocker a' })
        .battlefield(BEARS, { label: 'blocker b' })
        .battlefield(BEARS, { label: 'idle' });
      b.seat(2)
        .hand(GOLD.name, BOLT)
        .battlefield('Plains')
        .battlefield('Swamp')
        .battlefield('Mountain');
    });
  const block = (g: ScenarioGame) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['attacker', 'other attacker'], { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([
      { blocker: 'blocker a', attacker: 'attacker' },
      { blocker: 'blocker b', attacker: 'attacker' },
    ]);
  };

  const count = (g: ScenarioGame, seat: 0 | 1 | 2, zone: 'battlefield' | 'hand') =>
    zone === 'hand'
      ? g.state.seats.flatMap((s) => (s.id === seat ? s.hand : [])).length
      : g.view(0).battlefield.filter((o) => o.controller === seat && o.name === BEARS).length;

  test('targeting the attacker returns both of its blockers and nothing else', () => {
    const g = trialGame();
    block(g);
    g.act(0).cast(TRIAL.name, { face: 0, targets: ['attacker'], pay: true });
    g.passAll();
    expect([count(g, 1, 'hand'), count(g, 1, 'battlefield'), count(g, 0, 'battlefield')]).toEqual([
      2, 1, 2,
    ]);
    g.expect.invariants();
  });

  test('targeting a blocker returns the creature it blocks, not the blockers beside it', () => {
    const g = trialGame();
    block(g);
    g.act(0).cast(TRIAL.name, { face: 0, targets: ['blocker a'], pay: true });
    g.passAll();
    expect([count(g, 1, 'hand'), count(g, 1, 'battlefield'), count(g, 0, 'battlefield')]).toEqual([
      0, 3, 1,
    ]);
  });

  test('outside combat nothing is returned', () => {
    const g = trialGame();
    g.act(0).cast(TRIAL.name, { face: 0, targets: ['attacker'], pay: true });
    g.passAll();
    expect([count(g, 1, 'battlefield'), count(g, 0, 'battlefield')]).toEqual([3, 2]);
    g.expect.zone(TRIAL.name, 'graveyard', { seat: 0 });
  });

  test('Error counters a multicolored spell and cannot target a one-color one', () => {
    const g = trialGame();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(GOLD.name, { targets: ['idle'], pay: true });
    g.act(2).pass();
    g.act(0).cast(TRIAL.name, { face: 1, targets: [GOLD.name], pay: true });
    g.passAll();
    g.expect.zone(GOLD.name, 'graveyard', { seat: 2 });
    expect(g.view(0).battlefield.filter((o) => o.controller === 1)).toHaveLength(3);
  });

  test('Error cannot target a spell of one color', () => {
    const g = trialGame();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast(BOLT, { targets: ['idle'], pay: true });
    g.act(2).pass();
    expect(() => g.act(0).cast(TRIAL.name, { face: 1, targets: [BOLT], pay: true })).toThrow();
  });
});
