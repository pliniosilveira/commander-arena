// Rev, Tithe Extractor: the REAL Oracle text through the grammar with no override, played through applyAction. Combat damage: a Treasure and the top card of that player's library, face down, castable while exiled.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, spell, table } from './convert-2500-g2-helpers';

const REV = real('Rev, Tithe Extractor');
const BEAR = creature('Bear', '', 2, 2);
const STOLEN = creature('Stolen Ape', '', 3, 3);
const KILL = spell('Kill', 'Destroy target creature.');

type Game = ReturnType<typeof table>;
const nameOf = (g: Game, card: `c${number}`) =>
  g.state.definitions[g.state.cards[card]?.definition ?? -1]?.faces[0]?.name;
const exiled = (g: Game) => g.state.exile.map((id) => g.state.objects[id]);

function attack(seats: number) {
  let b = scenario({ seats });
  for (const card of [REV, BEAR, STOLEN, KILL]) b = b.define(card);
  for (let i = 0; i < seats; i += 1)
    b = b.seat(i).library(...(i === 1 ? [STOLEN.name] : []), ...Array<string>(5).fill('Plains'));
  const g = b
    .seat(0)
    .battlefield(REV.name, BEAR.name)
    .hand(KILL.name)
    .at('precombatMain', { turn: 3 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
  g.act(0).chooseTargets(BEAR.name);
  g.advanceTo('postcombatMain');
  return g;
}

describe('Rev, Tithe Extractor', () => {
  test.each([3, 4])(
    "%i seats: a Treasure and that player's top card, face down, castable later",
    (seats) => {
      const g = attack(seats);
      settle(g);
      const card = exiled(g).find((o) => o?.card != null && nameOf(g, o.card) === STOLEN.name);
      expect(card?.exiledFaceDown).toBe(true);
      expect(card?.owner).toBe(1);
      expect(g.state.battlefield.some((id) => g.state.objects[id]?.card === null)).toBe(true);
      // The card stays castable after Rev is gone; the Ape costs {0}.
      g.act(0).cast(KILL.name, { targets: [REV.name], pay: true });
      settle(g);
      g.act(0).cast({ name: STOLEN.name, seat: 1 }, { pay: true });
      settle(g);
      expect(
        g.state.battlefield.some((id) => {
          const c = g.state.objects[id]?.card;
          return c != null && nameOf(g, c) === STOLEN.name;
        }),
      ).toBe(true);
    },
  );

  test('the target of the attack trigger gains deathtouch', () => {
    const g = table([REV, BEAR], (b) => b.seat(0).battlefield(REV.name, BEAR.name));
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 2 } }]);
    g.act(0).chooseTargets(BEAR.name);
    settle(g);
    g.expect.derived(BEAR.name, { keywords: ['deathtouch'] });
  });
});
