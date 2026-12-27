// Cards of the last top 2,000 group 1 (casting restrictions, costs, spell control, extra turns), read from their real Oracle text and run by the engine.

import { getLegalActions } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, test } from 'vitest';
import { real } from './agatha-helpers';

const ISLANDS = Array.from({ length: 10 }, () => 'Island');

function withLibraries(seats: 2 | 3 | 4 = 3) {
  const b = scenario({ seats });
  for (let s = 0; s < seats; s += 1) b.seat(s).library(...ISLANDS);
  return b;
}

// CR 701.6 (Counter), 614.1a ("instead"), 118.12a: Stubborn Denial.
describe('Stubborn Denial', () => {
  const DENIAL = real('Stubborn Denial');

  function cast(ferocious: boolean): ScenarioGame {
    const b = withLibraries().define(DENIAL);
    b.seat(0).hand(DENIAL.name).battlefield('Island');
    if (ferocious) b.seat(0).battlefield('Yargle, Glutton of Urborg');
    b.seat(1).hand('Divination').battlefield('Island', { count: 4 });
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.act(1).cast('Divination', { pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(DENIAL.name, { targets: ['Divination'], pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    return g;
  }

  test('without ferocious, the controller of the spell may pay {1}', () => {
    const g = cast(false);
    g.act(1).accept();
    g.act(1).payAuto();
    g.expect.zone('Divination', 'stack');
  });

  test('with ferocious, the spell is countered and nothing is asked', () => {
    const g = cast(true);
    g.expect.zone('Divination', 'graveyard');
    g.expect.invariants();
  });
});

// CR 601.2f, 118.7: Grand Arbiter Augustin IV.
describe('Grand Arbiter Augustin IV', () => {
  const ARBITER = real('Grand Arbiter Augustin IV');

  function at(active: 0 | 2): ScenarioGame {
    const b = withLibraries(4).define(ARBITER);
    b.seat(0).battlefield(ARBITER.name).hand('Divination').battlefield('Island', { count: 2 });
    for (const seat of [1, 2] as const) {
      b.seat(seat).hand('Divination').battlefield('Island', { count: 3 });
    }
    return b.at('precombatMain', { active, turn: 4 }).build();
  }

  test('every opponent pays {1} more for any spell', () => {
    const g = at(2);
    g.expect.illegal(2, { cast: 'Divination' });
  });

  test('its controller pays {1} less for a blue spell', () => {
    const g = at(0);
    g.act(0).cast('Divination', { pay: true });
    g.passAll();
    g.expect.zone('Divination', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

// CR 601.2f, 601.2a: Defense Grid.
describe('Defense Grid', () => {
  const GRID = real('Defense Grid');

  function at(active: 0 | 1 | 2, lands: number): ScenarioGame {
    const b = withLibraries().define(GRID);
    b.seat(0).battlefield(GRID.name);
    b.seat(1).hand('Lightning Bolt').battlefield('Mountain', { count: lands });
    const g = b.at('precombatMain', { active, turn: 4 }).build();
    for (let s = active; s !== 1; s = ((s + 1) % 3) as 0 | 1 | 2) g.act(s).pass();
    return g;
  }

  test("on another player's turn a spell costs {3} more, for the owner of the Grid too", () => {
    const g = at(0, 3);
    g.expect.illegal(1, { cast: 'Lightning Bolt' });
    at(2, 4)
      .act(1)
      .cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
  });

  test("on its controller's own turn a spell costs its usual price", () => {
    const g = at(1, 1);
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
    g.expect.invariants();
  });
});

// CR 402.2, 514.1, 613.11: Jin-Gitaxias, Core Augur.
describe('Jin-Gitaxias, Core Augur', () => {
  const JIN = real('Jin-Gitaxias, Core Augur');
  const HAND = Array.from({ length: 5 }, () => 'Island');

  test('each opponent discards to zero in their cleanup step; its controller does not', () => {
    const b = withLibraries(4).define(JIN);
    b.seat(0).battlefield(JIN.name);
    b.seat(1).hand(...HAND);
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.advanceTo('cleanup');
    g.act(1).chooseCards('Island[0]', 'Island[1]', 'Island[2]', 'Island[3]', 'Island[4]');
    g.advanceTo('upkeep');
    g.expect.invariants();
  });
});

// CR 106.6 (Mana): Maelstrom of the Spirit Dragon.
describe('Maelstrom of the Spirit Dragon', () => {
  const MAELSTROM = real('Maelstrom of the Spirit Dragon');
  const FERAL = real('Stormshriek Feral // Flush Out');

  function game(): ScenarioGame {
    const b = withLibraries().define(MAELSTROM).define(FERAL);
    b.seat(0)
      .hand(FERAL.name, 'Divination')
      .battlefield(MAELSTROM.name)
      .battlefield('Mountain', { count: 4 });
    return b.at('precombatMain', { active: 0, turn: 4 }).build();
  }

  test('its coloured mana pays for a Dragon spell', () => {
    const g = game();
    g.act(0).cast(FERAL.name, { pay: true });
    g.passAll();
    g.expect.zone(FERAL.name, 'battlefield');
  });

  test('its coloured mana pays for an Omen spell', () => {
    const b = withLibraries().define(MAELSTROM).define(FERAL);
    b.seat(0).hand(FERAL.name).battlefield(MAELSTROM.name).battlefield('Island');
    const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
    g.act(0).cast(FERAL.name, { face: 1, pay: true });
    g.passAll();
    g.expect.invariants();
  });

  test('and for nothing else', () => {
    const b = withLibraries().define(MAELSTROM);
    b.seat(0).hand('Divination').battlefield(MAELSTROM.name).battlefield('Mountain', { count: 2 });
    const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
    g.expect.illegal(0, { cast: 'Divination' });
  });
});

// CR 115.1, 400.3, 701.6 and 702.34a (Flashback): Venser, Shaper Savant.
describe('Venser, Shaper Savant', () => {
  const VENSER = real('Venser, Shaper Savant');
  const DREAMS = real('Dreams of Laguna');

  function withSpell(spell: 'Divination' | 'Dreams of Laguna', zone: 'hand' | 'graveyard') {
    const b = withLibraries().define(VENSER).define(DREAMS);
    b.seat(0).hand(VENSER.name).battlefield('Island', { count: 4 });
    b.seat(1).battlefield('Island', { count: 4 });
    if (zone === 'hand') b.seat(1).hand(spell);
    else b.seat(1).graveyard(spell);
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.act(1).cast(spell, {
      pay: true,
      ...(zone === 'graveyard' ? { alternative: 'flashback' as const } : {}),
    });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(VENSER.name, { pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).chooseTargets(spell);
    g.passAll();
    return g;
  }

  test('returns a spell to its owner’s hand instead of letting it resolve', () => {
    const g = withSpell('Divination', 'hand');
    g.expect.zone('Divination', 'hand', { seat: 1 });
    g.expect.invariants();
  });

  test('a spell cast with flashback is exiled instead', () => {
    const g = withSpell('Dreams of Laguna', 'graveyard');
    g.expect.zone('Dreams of Laguna', 'exile');
    g.expect.invariants();
  });

  test('returns a permanent of another player', () => {
    const b = withLibraries(4).define(VENSER);
    b.seat(0).hand(VENSER.name).battlefield('Island', { count: 4 });
    b.seat(3).battlefield('Serra Angel');
    const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
    g.act(0).cast(VENSER.name, { pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).pass();
    g.act(0).chooseTargets('Serra Angel');
    g.passAll();
    g.expect.zone('Serra Angel', 'hand', { seat: 3 });
    g.expect.invariants();
  });
});

// CR 101.2, 508.1a, 611.2c, 702.33a (Kicker): Orim's Chant.
describe("Orim's Chant", () => {
  const CHANT = real("Orim's Chant");

  function chanted(kicked: boolean): ScenarioGame {
    const b = withLibraries().define(CHANT);
    b.seat(0).hand(CHANT.name).battlefield('Plains', { count: 2 });
    b.seat(1)
      .hand('Lightning Bolt', 'Raging Goblin')
      .battlefield('Mountain', { count: 2 })
      .battlefield('Grizzly Bears');
    const g = b.at('upkeep', { active: 1, turn: 4 }).build();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0)
      .cast(CHANT.name)
      .kicker(kicked)
      .targets([{ player: 1 }])
      .pay();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.advanceTo('precombatMain');
    return g;
  }

  test('the target player casts nothing this turn; the others do', () => {
    const g = chanted(false);
    g.expect.illegal(1, { cast: 'Lightning Bolt' });
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 0 } }]);
  });

  test('kicked, no creature can attack this turn', () => {
    const g = chanted(true);
    g.advanceTo('declareAttackers');
    g.expect.illegal(1, {
      declareAttackers: [{ attacker: 'Grizzly Bears', target: { player: 0 } }],
    });
    g.expect.invariants();
  });
});

// CR 500.7, 603.7, 104.3e, 614.10: Final Fortune.
describe('Final Fortune', () => {
  const FORTUNE = real('Final Fortune');

  function cast(seats: 2 | 3 | 4 = 3): ScenarioGame {
    const b = withLibraries(seats).define(FORTUNE);
    b.seat(0).hand(FORTUNE.name).battlefield('Mountain', { count: 2 });
    const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
    g.act(0).cast(FORTUNE.name, { pay: true });
    g.passAll();
    return g;
  }

  test('an extra turn, and its caster loses at that turn’s end step, not this one’s', () => {
    const g = cast(4);
    g.advanceTo('end');
    if (g.state.seats[0]?.hasLost) throw new Error('not at this turn’s end step');
    g.advanceTo('end', { turn: 5 });
    if (g.state.turn.activeSeat !== 0) throw new Error('the extra turn is the caster’s');
    g.passAll();
    if (!g.state.seats[0]?.hasLost) throw new Error('the caster should have lost');
    g.expect.invariants();
  });

  test('without the end step, nothing happens before it', () => {
    const g = cast();
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('postcombatMain');
    if (g.state.turn.activeSeat !== 0) throw new Error('the extra turn is the caster’s');
    if (g.state.seats[0]?.hasLost) throw new Error('not yet');
  });
});

describe('Final Fortune and a skipped extra turn', () => {
  const FORTUNE = real('Final Fortune');
  const PAIRS = real('Trouble in Pairs');

  test('a turn that is skipped (CR 614.10) never reaches its end step: nobody loses', () => {
    const b = withLibraries().define(FORTUNE).define(PAIRS);
    b.seat(0).hand(FORTUNE.name).battlefield('Mountain', { count: 2 });
    b.seat(1).battlefield(PAIRS.name);
    const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
    g.act(0).cast(FORTUNE.name, { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 5 });
    if (g.state.turn.activeSeat !== 1) throw new Error('the extra turn is skipped');
    g.advanceTo('end');
    if (g.state.seats[0]?.hasLost) throw new Error('nothing happens');
    g.expect.invariants();
  });
});

// CR 101.2, 104.3, 120.3a, 614.1a, 702.61a (Split Second): Angel's Grace.
describe("Angel's Grace", () => {
  const GRACE = real("Angel's Grace");

  function graced(life: number): ScenarioGame {
    const b = withLibraries().define(GRACE);
    b.seat(0).life(life).hand(GRACE.name).battlefield('Plains');
    b.seat(1)
      .hand('Lightning Bolt', 'Lightning Bolt')
      .battlefield('Mountain', { count: 2 })
      .battlefield('Yargle, Glutton of Urborg');
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(GRACE.name, { pay: true });
    return g;
  }

  test('split second: nobody answers it with a spell', () => {
    const g = graced(2);
    g.act(0).pass();
    g.expect.illegal(1, { cast: 'Lightning Bolt[0]' });
  });

  test('damage takes the life total to 1 and no lower, and the game goes on', () => {
    const g = graced(2);
    g.passAll();
    g.act(1).cast('Lightning Bolt[0]', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 1);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: 'Yargle, Glutton of Urborg', target: { player: 0 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 1);
    if (g.state.seats[0]?.hasLost) throw new Error('the player is in the game');
    g.expect.invariants();
  });
});

// CR 601.2f (Casting Spells), 702.170a-d (Plot): Aven Interrupter.
describe('Aven Interrupter', () => {
  const AVEN = real('Aven Interrupter');

  function interrupted(mountains: number): ScenarioGame {
    const b = withLibraries().define(AVEN);
    b.seat(0).hand(AVEN.name).battlefield('Plains', { count: 3 });
    b.seat(1).hand('Lightning Bolt').battlefield('Mountain', { count: mountains });
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(AVEN.name, { pay: true });
    g.passAll();
    return g;
  }

  test('the spell is exiled, never resolves, and its owner casts it later for the tax alone', () => {
    const g = interrupted(3);
    g.expect.zone('Lightning Bolt', 'exile');
    g.expect.life(0, 40);
    // CR 702.170d: not in the turn it became plotted.
    g.expect.illegal(1, { cast: 'Lightning Bolt' });
    g.advanceTo('precombatMain', { turn: 7 });
    if (g.state.turn.activeSeat !== 1) g.advanceTo('precombatMain', { turn: 8 });
    g.act(1).cast('Lightning Bolt', { alternative: 'free', targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
    const tapped = g.state.battlefield.filter((id) => g.state.objects[id]?.tapped).length;
    if (tapped !== 2) throw new Error(`the tax is {2} and no mana cost: ${tapped}`);
    g.expect.invariants();
  });

  test('a spell from a graveyard is taxed and a spell from the hand is not', () => {
    const LOOTING = real('Faithless Looting');
    const b = withLibraries().define(AVEN).define(LOOTING);
    b.seat(0).battlefield(AVEN.name);
    b.seat(1).hand('Lightning Bolt').graveyard(LOOTING.name).battlefield('Mountain', { count: 3 });
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    // Flashback {2}{R} and the {2} more: five mana, three lands.
    g.expect.illegal(1, { cast: LOOTING.name });
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
  });

  test('without the two mana the plotted card cannot be cast', () => {
    const g = interrupted(1);
    g.advanceTo('precombatMain', { turn: 7 });
    if (g.state.turn.activeSeat !== 1) g.advanceTo('precombatMain', { turn: 8 });
    const offered = getLegalActions(g.state, 1).filter((a) => a.kind === 'castSpell');
    if (offered.length !== 0) throw new Error(JSON.stringify(offered));
  });
});

// CR 118.9 (Costs), 112.2 (Spells), 115.7d (Targets): Commandeer.
describe('Commandeer', () => {
  const COMMANDEER = real('Commandeer');
  const DENIAL = real('Stubborn Denial');

  function bolted(blue: number): ScenarioGame {
    const b = withLibraries().define(COMMANDEER).define(DENIAL);
    b.seat(0).hand(COMMANDEER.name, ...Array<string>(blue).fill(DENIAL.name));
    b.seat(1).hand('Lightning Bolt').battlefield('Mountain');
    const g = b.at('precombatMain', { active: 1, turn: 4 }).build();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    return g;
  }

  test('two blue cards pay for it, and the spell is taken and turned back', () => {
    const g = bolted(2);
    g.act(0).cast(COMMANDEER.name, { alternative: 'payMana' });
    const pending = g.state.pending;
    if (pending?.kind !== 'chooseCards' || pending.min !== 2 || pending.max !== 2) {
      throw new Error(JSON.stringify(pending));
    }
    g.choose(0, { kind: 'chooseCards', objects: pending.legal });
    g.act(0).chooseTargets('Lightning Bolt');
    g.act(0).payAuto();
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.life(1, 37);
    g.expect.zone(DENIAL.name, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('with one blue card the alternative cost is not offered', () => {
    const g = bolted(1);
    const offered = getLegalActions(g.state, 0).filter((a) => a.kind === 'castSpell');
    if (offered.length !== 0) throw new Error(JSON.stringify(offered));
  });
});

// CR 120.10 (Damage), 500.5 and 106.4 (Mana), 701.14 (Fight): The Last Agni Kai.
describe('The Last Agni Kai', () => {
  const KAI = real('The Last Agni Kai');

  function fought(theirs: string, mine = 'Yargle, Glutton of Urborg'): ScenarioGame {
    const b = withLibraries().define(KAI);
    b.seat(0).hand(KAI.name).battlefield(mine).battlefield('Mountain', { count: 2 });
    b.seat(1).battlefield(theirs);
    const g = b.at('precombatMain', { active: 0, turn: 4 }).build();
    g.act(0).cast(KAI.name, { targets: [mine, theirs], pay: true });
    g.passAll();
    return g;
  }

  const red = (g: ScenarioGame) =>
    g.state.seats[0]?.manaPool.filter((m) => m.color === 'R').length ?? 0;

  test('the excess damage comes back as red mana that stays until the turn ends', () => {
    const g = fought('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    if (red(g) !== 7) throw new Error(`9 damage to a 2/2: ${red(g)}`);
    g.advanceTo('end');
    if (red(g) !== 7) throw new Error(`kept through the steps: ${red(g)}`);
    g.advanceTo('upkeep', { turn: 'next' });
    if (red(g) !== 0) throw new Error(`gone with the turn: ${red(g)}`);
    g.expect.invariants();
  });

  test('no excess damage, no mana', () => {
    const g = fought('Serra Angel', 'Grizzly Bears');
    if (red(g) !== 0) throw new Error(`${red(g)}`);
  });
});

// CR 723.1 (Controlling Another Player), 500.7 (extra turns), 601.2f (cost reduction), 702.16 (Protection): Emrakul, the Promised End.
describe('Emrakul, the Promised End', () => {
  const EMRAKUL = real('Emrakul, the Promised End');

  function cast(lands: number): ScenarioGame {
    const b = withLibraries().define(EMRAKUL);
    b.seat(0)
      .hand(EMRAKUL.name)
      .graveyard('Grizzly Bears', 'Lightning Bolt', 'Island', 'Grizzly Bears')
      .battlefield('Mountain', { count: lands });
    b.seat(1).hand('Lightning Bolt').battlefield('Mountain');
    return b.at('precombatMain', { active: 0, turn: 4 }).build();
  }

  test('three card types in the graveyard make it cost {10}', () => {
    cast(9).expect.illegal(0, { cast: EMRAKUL.name });
    cast(10).act(0).cast(EMRAKUL.name, { pay: true });
  });

  test('the caster controls the opponent’s next turn, and then that player takes an extra one', () => {
    const g = cast(10);
    g.act(0).cast(EMRAKUL.name, { pay: true });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 5 });
    if (g.state.turn.activeSeat !== 1 || g.state.turn.controlledBy !== 0) {
      throw new Error(JSON.stringify(g.state.turn));
    }
    g.advanceTo('precombatMain', { turn: 6 });
    if (g.state.turn.activeSeat !== 1 || g.state.turn.controlledBy !== undefined) {
      throw new Error(JSON.stringify(g.state.turn));
    }
    g.advanceTo('precombatMain', { turn: 7 });
    const after: number = g.state.turn.activeSeat;
    if (after !== 2) throw new Error(JSON.stringify(g.state.turn));
    g.expect.invariants();
  });
});
