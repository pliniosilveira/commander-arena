// "When damage is prevented this way, ~ deals that much damage to that source's controller and you draw that many cards" (CR 603.12, 603.7, 615.5, 615.8, 609.7a): a shield for the
// next damage of a source of the controller's choice whose additional effect is a triggered ability. It triggers when the shield prevents damage, waits for the next time a player would
// receive priority, and is a spell or ability of its own on the stack (it can be responded to); it reads the damage prevented ("that much", "that many") and the controller of the source
// as it was when the damage was prevented. The card is SYNTHETIC, defined here.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const WAY = 'SYNTHETIC New Way Shield';
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

const effect: Effect = {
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
};

const WAY_CARD = singleFace({
  name: WAY,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    "The next time a source of your choice would deal damage to you this turn, prevent that damage. When damage is prevented this way, this spell deals that much damage to that source's controller and you draw that many cards.",
  spell: { effect },
});

const topIsAbility = (g: ScenarioGame): boolean => {
  const top = g.state.stack[0];
  return top !== undefined && g.state.objects[top]?.stack?.kind === 'ability';
};

/** Seat 0 has Bears and a Bolt; seat 1 has the shield; seat 2 a Bolt. */
const game = (): ScenarioGame =>
  scenario({ seats: 3 })
    .define(WAY_CARD)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(BEARS, { label: 'bears' })
    .battlefield('Mountain', 'Mountain')
    .hand(BOLT, BOLT)
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Plains')
    .hand(WAY)
    .seat(2)
    .library(...LIBRARY)
    .battlefield('Mountain')
    .hand(BOLT)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('a prevention shield whose additional effect is a triggered ability (CR 603.12, 615.5)', () => {
  test('the card is valid', () => {
    expect(validateCard(WAY_CARD)).toEqual([]);
  });

  test('the Bolt chosen on the stack: its damage is prevented, then the trigger goes on the stack and deals 3 to its controller and draws 3', () => {
    const g = game();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.act(0).pass();
    g.act(1).cast(WAY, { pay: true });
    g.passAll();
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 0 });
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(0, 37);
    g.expect.handSize(1, 3);
    g.expect.life(2, 40);
    g.expect.invariants();
  });

  test('the triggered ability uses the stack: it is there after the prevention, before it resolves', () => {
    const g = game();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.act(0).pass();
    g.act(1).cast(WAY, { pay: true });
    g.passAll();
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 0 });
    // The shield resolves; the Bolt resolves and its damage is prevented; the triggered ability is put on the stack.
    for (let i = 0; i < 20 && !topIsAbility(g); i += 1) {
      const d = g.state.pending;
      if (d?.kind !== 'priority') break;
      g.act(d.seat).pass();
    }
    g.expect.life(1, 40);
    g.expect.life(0, 40);
    expect(g.state.stack).toHaveLength(1);
    expect(topIsAbility(g)).toBe(true);
    g.passAll();
    g.expect.life(0, 37);
    g.expect.handSize(1, 3);
  });

  test('a permanent chosen: its combat damage to the controller is prevented, its controller is dealt that much, and the shield is used up', () => {
    const g = game();
    g.act(0).pass();
    g.act(1).cast(WAY, { pay: true });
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

  test('damage from another source, or to another player, triggers nothing', () => {
    const g = game();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 2 }] });
    g.act(0).pass();
    g.act(1).cast(WAY, { pay: true });
    g.passAll();
    g.act(1).choosePermanents({ name: BOLT, zone: 'stack', seat: 0 });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.life(0, 40);
    g.expect.handSize(1, 0);
  });
});

describe('the validator of whenPrevented', () => {
  const [choice, shield] = effect.kind === 'sequence' ? effect.effects : [];
  const shieldOf = (extra: Record<string, unknown>) =>
    singleFace({
      name: 'SYNTHETIC Bad Shield',
      manaCost: ['W'],
      types: ['instant'],
      colors: ['W'],
      colorIdentity: ['W'],
      oracleText: 'test',
      spell: {
        effect: {
          kind: 'sequence',
          effects: [choice, { ...shield, ...extra }] as Effect[],
        },
      },
    });

  test('the selector is listed', async () => {
    const { SUPPORTED_FEATURES } = await import('../src/index');
    expect(SUPPORTED_FEATURES.selectorKinds).toContain('damagePreventedTrigger');
  });

  test('only with a shield that prevents all, with no other additional effect, made by a resolving spell', () => {
    const paths = (extra: Record<string, unknown>) =>
      validateCard(shieldOf(extra)).map((i) => i.path);
    expect(paths({ amount: 3, once: undefined })).toContainEqual(
      expect.stringContaining('whenPrevented'),
    );
    expect(paths({ reflect: 'sourceController' })).toContainEqual(
      expect.stringContaining('whenPrevented'),
    );
    expect(paths({ gainPrevented: true })).toContainEqual(expect.stringContaining('whenPrevented'));
    expect(paths({ whenPrevented: {} })).toContainEqual(expect.stringContaining('whenPrevented'));
  });

  test('its effect is checked: a target it does not declare is an issue', () => {
    const issues = validateCard(
      shieldOf({
        whenPrevented: {
          effect: { kind: 'dealDamage', amount: 2, to: { kind: 'target', id: 't9' } },
        },
      }),
    );
    expect(issues.map((i) => i.path)).toContainEqual(
      expect.stringContaining('whenPrevented.effect'),
    );
  });
});
