// Halvar, God of Battle // Sword of the Realms: their REAL Oracle text through the grammar with no override, played through applyAction (CR 702.4, 301.5, 303.4, 701.3).
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table } from './convert-2500-g2-helpers';

const HALVAR = real('Halvar, God of Battle // Sword of the Realms');
const BEAR = creature('Bear', '', 2, 2);
const OX = creature('Ox', '', 2, 2);
const BLADE = made({
  name: 'SYNTHETIC Blade',
  manaCost: '{0}',
  typeLine: 'Artifact — Equipment',
  oracleText: 'Equipped creature gets +1/+0.\nEquip {1}',
});
const WARD = made({
  name: 'SYNTHETIC Ward',
  manaCost: '{0}',
  typeLine: 'Enchantment — Aura',
  oracleText: 'Enchant creature\nEnchanted creature gets +0/+1.',
});
const front = HALVAR.name;

const named = (g: ReturnType<typeof table>, name: string) =>
  Object.values(g.state.objects).find(
    (o) =>
      o.zone === 'battlefield' &&
      g.state.definitions[g.state.cards[o.card ?? '']?.definition ?? '']?.faces[0]?.name === name,
  );

/** To the beginning of combat; the trigger's targets (if any attachment is there) are left unused. */
function toAttack(g: ReturnType<typeof table>) {
  g.advanceTo('beginningOfCombat');
  if (g.state.pending?.kind === 'targets') {
    g.act(0).chooseTargets(BLADE.name, BEAR.name);
    settle(g);
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).decline();
  }
  settle(g);
}

function damageFrom(carried: typeof BLADE | null, seats = 3) {
  const g = table(
    [HALVAR, BEAR, BLADE, WARD],
    (b) => {
      const s = b.seat(0).battlefield(HALVAR.name, BEAR.name);
      return carried === null ? s : s.battlefield(carried.name, { attachedTo: BEAR.name });
    },
    seats,
  );
  g.advanceTo('beginningOfCombat');
  if (g.state.pending?.kind === 'targets') {
    g.act(0).chooseTargets(carried?.name ?? BLADE.name, BEAR.name);
    settle(g);
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).decline();
  }
  settle(g);
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
  g.advanceTo('postcombatMain');
  return 40 - (g.state.seats[1]?.life ?? 0);
}

describe('Halvar, God of Battle', () => {
  test.each([3, 4])('%i seats: an equipped or enchanted creature has double strike', (seats) => {
    expect(damageFrom(BLADE, seats)).toBe(6);
    expect(damageFrom(WARD, seats)).toBe(4);
    expect(damageFrom(null, seats)).toBe(2);
  });

  test('at each combat, every player turn, it may move an attachment between my creatures', () => {
    const g = table(
      [HALVAR, BEAR, OX, BLADE],
      (b) =>
        b
          .seat(0)
          .battlefield(HALVAR.name, BEAR.name, OX.name)
          .battlefield(BLADE.name, { attachedTo: BEAR.name }),
      3,
      1,
    );
    g.advanceTo('beginningOfCombat');
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets(BLADE.name, OX.name);
    settle(g);
    g.act(0).accept();
    settle(g);
    expect(named(g, BLADE.name)?.attachedTo).toBe(named(g, OX.name)?.id);
  });

  test('with no attachment on a creature of mine there is nothing to target', () => {
    const g = table([HALVAR, BEAR, BLADE], (b) =>
      b.seat(0).battlefield(HALVAR.name, BEAR.name, BLADE.name),
    );
    g.advanceTo('beginningOfCombat');
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(0);
  });
});

describe('Sword of the Realms', () => {
  test("the creature it equips returns to its owner's hand when it dies", () => {
    const KILL = spell('Kill', 'Destroy target creature.');
    const g = table([HALVAR, BEAR, KILL], (b) =>
      b
        .seat(0)
        .hand(HALVAR.name, KILL.name)
        .battlefield(BEAR.name, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'),
    );
    g.act(0).cast(HALVAR.name, { face: 1, pay: true });
    settle(g);
    g.act(0).activate(HALVAR.name, { targets: [BEAR.name], pay: true });
    settle(g);
    g.act(0).cast(KILL.name, { targets: [BEAR.name], pay: true });
    settle(g);
    expect(g.state.seats[0]?.hand).toHaveLength(1);
  });
});
