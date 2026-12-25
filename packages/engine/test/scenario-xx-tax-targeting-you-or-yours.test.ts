// "Spells your opponents cast that target you or a permanent you control cost {2} more to cast." (`costIncrease` of spells matching `targetsPlayer: 'you'` or `targetsObject` of a
// permanent you control). Pins: CR 601.2c and 601.2f (the targets are chosen, then the total cost is determined), the tax once per spell. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const SIEGE_TAX = {
  kind: 'static',
  static: {
    kind: 'costIncrease',
    spells: {
      controller: 'opponent',
      anyOf: [
        { targetsPlayer: 'you' },
        { targetsObject: { zone: 'battlefield', controller: 'you' } },
      ],
    },
    amount: 2,
  },
} as const;
const SIEGE = singleFace({
  name: 'SYNTHETIC Ward Wall',
  manaCost: ['2', 'U'],
  types: ['enchantment'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Spells your opponents cast that target you or a permanent you control cost {2} more to cast.',
  abilities: [SIEGE_TAX],
});
const ZAP = singleFace({
  name: 'SYNTHETIC Zap',
  manaCost: ['R'],
  types: ['instant'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText: 'Deals 1 damage to any target.',
  spell: {
    targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
    effect: { kind: 'dealDamage', to: { kind: 'target', id: 't1' }, amount: 1 },
  },
});

const board = (mountains: number) => {
  const s = scenario({ seats: 3 }).define(SIEGE).define(ZAP);
  s.seat(0).battlefield(SIEGE.name, 'Grizzly Bears');
  s.seat(1)
    .hand(ZAP.name)
    .battlefield(...Array.from({ length: mountains }, () => 'Mountain'));
  s.seat(2);
  return s.at('precombatMain', { active: 1 }).build();
};

describe('a tax on spells that target you or a permanent you control (CR 601.2f)', () => {
  test('aimed at the controller, one Mountain is not enough', () => {
    const g = board(1);
    expect(() => g.act(1).cast(ZAP.name, { targets: [{ player: 0 }], pay: true })).toThrow();
  });

  test('aimed at a permanent of the controller it costs {2} more', () => {
    const g = board(3);
    g.act(1).cast(ZAP.name, { targets: ['Grizzly Bears'], pay: true });
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      3,
    );
  });

  test('aimed at a third player it costs nothing more', () => {
    const g = board(1);
    g.act(1).cast(ZAP.name, { targets: [{ player: 2 }], pay: true });
  });

  test('aimed at the caster it costs nothing more', () => {
    const g = board(1);
    g.act(1).cast(ZAP.name, { targets: [{ player: 1 }], pay: true });
  });
});

describe('the tax linked to the option chosen as the permanent entered (CR 607.2d)', () => {
  const chosen = singleFace({
    name: 'SYNTHETIC Chosen Wall',
    manaCost: ['2', 'U'],
    types: ['enchantment'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText:
      'As this enchantment enters, choose Khans or Dragons. • Dragons — Spells your opponents cast that target you or a permanent you control cost {2} more to cast.',
    abilities: [
      {
        kind: 'replacement',
        replacement: { kind: 'asEntersChoose', what: 'option', options: ['Khans', 'Dragons'] },
      },
      { ...SIEGE_TAX, condition: { kind: 'chosenOption', option: 'Dragons' } },
    ],
  });

  const cast = (option: 'Khans' | 'Dragons') => {
    const s = scenario({ seats: 3 }).define(chosen).define(ZAP);
    s.seat(0).hand(chosen.name).battlefield('Island', 'Island', 'Island');
    s.seat(1).hand(ZAP.name).battlefield('Mountain');
    s.seat(2);
    const g = s.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(chosen.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption(option);
    g.act(0).pass();
    return () => g.act(1).cast(ZAP.name, { targets: [{ player: 0 }], pay: true });
  };

  test('with Dragons the spell costs more, with Khans it does not', () => {
    expect(cast('Dragons')).toThrow();
    expect(cast('Khans')).not.toThrow();
  });
});
