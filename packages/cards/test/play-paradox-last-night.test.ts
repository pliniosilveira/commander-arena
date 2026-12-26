// Last Night Together (the real card of the golden corpus): "Choose two target creatures. Untap them. Put two +1/+1 counters on each of them. They gain vigilance, indestructible, and haste
// until end of turn. After this main phase, there is an additional combat phase. Only the chosen creatures can attack during that combat phase." Pins CR 500.8 and 508.1c.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real, synthetic } from './play-paradox-helpers';

const NIGHT = real('Last Night Together');
const creature = (name: string) => synthetic(name, { power: 2, toughness: 2 });
const A = creature('SYNTHETIC A');
const B = creature('SYNTHETIC B');
const C = creature('SYNTHETIC C');

describe('Last Night Together', () => {
  test('untaps and pumps the two, and only they attack in the added combat', () => {
    let b = scenario({ seats: 3 });
    for (const c of [NIGHT, A, B, C]) b = b.define(c);
    b = b
      .seat(0)
      .battlefield(A.name, { tapped: true })
      .battlefield(B.name, C.name, 'Mountain', 'Forest', 'Forest', 'Forest', 'Forest')
      .hand(NIGHT.name)
      .library('Forest');
    b = b.seat(1).library('Forest');
    b = b.seat(2).library('Forest');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(NIGHT.name, { pay: true, targets: [A.name, B.name] });
    g.passAll();
    const of = (n: string) => getView(g.state, 0).battlefield.find((p) => p.name === n);
    expect([of(A.name)?.tapped, of(A.name)?.power, of(B.name)?.power, of(C.name)?.power]).toEqual([
      false,
      4,
      4,
      2,
    ]);
    g.advanceTo('declareAttackers');
    expect(() => g.act(0).attack([C.name], { player: 1 })).toThrow();
    g.act(0).attack([A.name, B.name], { player: 1 });
    g.passAll();
    g.advanceTo('declareAttackers');
    // the turn's own combat phase: every creature may attack again.
    g.act(0).attack([C.name], { player: 2 });
  });
});
