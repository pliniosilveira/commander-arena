// Evasive Maneuvers deck, group A (issue 218): Curse of Inertia, Derevi, Empyrial Tactician and Sword of the Paruns, read from their real Oracle text and run by the engine at three
// seats. Pins: CR 113.6b (the zone an ability works from), CR 603.2c (one ability with two events), CR 603.3d and 608.2d (the attacking player chooses), and the rulings of
// Derevi (2020-11-10: only from the command zone, no cast, no tax) and Sword of the Paruns (2024-01-12: the +0/+2 is lost as the equipped creature becomes tapped).
import { getLegalActions } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const DEREVI = real('Derevi, Empyrial Tactician');
const CURSE = real('Curse of Inertia');
const SWORD = real('Sword of the Paruns');
const FILLER = Array.from({ length: 12 }, () => 'Island');

const table = () => {
  const b = scenario({ seats: 3 }).define(DEREVI).define(CURSE).define(SWORD);
  for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
  return b;
};

describe('Derevi, Empyrial Tactician', () => {
  test('from the command zone it enters by its ability and then may tap a permanent', () => {
    const b = table();
    b.seat(0).commander(DEREVI.name).battlefield('Forest', 'Plains', 'Island', 'Island');
    b.seat(2).battlefield('Grizzly Bears');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).activate({ name: DEREVI.name, zone: 'command' }, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ name: 'Grizzly Bears', seat: 2 });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('Tap it');
    expect(g.object({ name: DEREVI.name, seat: 0 }).zone).toBe('battlefield');
    expect(g.object({ name: 'Grizzly Bears', seat: 2 }).tapped).toBe(true);
  });

  test('a creature of the controller dealing combat damage triggers it too', () => {
    const b = table();
    b.seat(0).battlefield(DEREVI.name).battlefield('Raging Goblin');
    b.seat(2).battlefield('Grizzly Bears');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Raging Goblin', { player: 1 });
    for (let i = 0; i < 20 && g.state.pending?.kind !== 'targets'; i += 1) g.pass();
    g.act(0).chooseTargets({ name: 'Grizzly Bears', seat: 2 });
    expect(g.state.stack).toHaveLength(1);
  });

  test('on the battlefield there is nothing to activate', () => {
    const b = table();
    b.seat(0).battlefield(DEREVI.name).battlefield('Forest', 'Plains', 'Island', 'Island');
    const g = b.at('precombatMain', { active: 0 }).build();
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'activate')).toEqual([]);
  });
});

describe('Curse of Inertia', () => {
  test('the player attacking the enchanted player chooses the target and untaps it', () => {
    const b = table();
    b.seat(0).hand(CURSE.name).battlefield('Island', 'Island', 'Island');
    b.seat(1).battlefield('Raging Goblin');
    b.seat(2).battlefield('Grizzly Bears', { tapped: true });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(CURSE.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack('Raging Goblin', { player: 2 });
    expect(g.state.pending).toMatchObject({ kind: 'targets', seat: 1 });
    g.act(1).chooseTargets({ name: 'Grizzly Bears', seat: 2 });
    g.passAll();
    g.act(1).chooseOption('Untap it');
    expect(g.object({ name: 'Grizzly Bears', seat: 2 }).tapped).toBe(false);
  });
});

describe('Sword of the Paruns', () => {
  test('{3} taps the equipped creature, and the bonuses follow', () => {
    const b = table();
    b.seat(0).battlefield('Grizzly Bears').battlefield(SWORD.name, { attachedTo: 'Grizzly Bears' });
    b.seat(0).battlefield('Island', 'Island', 'Island').battlefield('Raging Goblin');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.expect.pt({ name: 'Raging Goblin', seat: 0 }, 1, 3);
    g.act(0).activate(SWORD.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Tap it');
    expect(g.object({ name: 'Grizzly Bears', seat: 0 }).tapped).toBe(true);
    g.expect.pt({ name: 'Grizzly Bears', seat: 0 }, 4, 2);
    g.expect.pt({ name: 'Raging Goblin', seat: 0 }, 1, 1);
  });
});
