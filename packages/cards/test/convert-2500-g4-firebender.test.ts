// Firebender Ascension: its REAL Oracle text through the grammar with no override, played through applyAction. A Soldier with firebending; a quest counter each time an attack makes a creature's
// ability trigger; from the fourth counter on that ability may be copied.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const ASCENSION = real('Firebender Ascension');
const PINGER = creature('Pinger', 'Whenever this creature attacks, you gain 1 life.', 2, 2);
const BEAR = creature('Bear', '', 2, 2);
const BENDER = creature('Bender', 'Firebending 1', 2, 2);
const BOTH = creature('Both', 'Whenever this creature enters or attacks, you gain 1 life.', 2, 2);

type Game = ReturnType<typeof table>;
const quests = (g: Game) =>
  g.state.battlefield.map((id) => g.state.objects[id]).find((o) => (o?.counters.quest ?? 0) > 0)
    ?.counters.quest ?? 0;

function attack(counters: number, attacker = PINGER.name, seats = 3) {
  const g = table(
    [ASCENSION, PINGER, BEAR, BENDER, BOTH],
    (b) =>
      b
        .seat(0)
        .battlefield(ASCENSION.name, { counters: { quest: counters } })
        .battlefield(attacker),
    seats,
  );
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([{ attacker, target: { player: 1 } }]);
  return g;
}

function resolve(g: Game, copy: boolean) {
  for (let i = 0; i < 60; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    else if (d?.kind === 'confirmOptional') copy ? g.act(d.seat).accept() : g.act(d.seat).decline();
    else if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
    else return;
  }
}

describe('Firebender Ascension', () => {
  test('enters: a 2/2 Soldier with firebending 1', () => {
    const g = table([ASCENSION], (b) =>
      b.seat(0).hand(ASCENSION.name).battlefield('Mountain', 'Mountain'),
    );
    g.act(0).cast(ASCENSION.name, { pay: true });
    settle(g);
    const token = g.state.battlefield
      .map((id) => g.state.objects[id])
      .find((o) => o?.card === null);
    expect(token).toBeDefined();
  });

  test.each([3, 4])('%i seats: a quest counter and no copy below four', (seats) => {
    const g = attack(1, PINGER.name, seats);
    resolve(g, true);
    expect(quests(g)).toBe(2);
    expect(g.state.seats[0]?.life).toBe(41);
  });

  test('the fourth counter copies the ability', () => {
    const g = attack(3);
    resolve(g, true);
    expect(quests(g)).toBe(4);
    expect(g.state.seats[0]?.life).toBe(42);
  });

  test('and the copy may be declined', () => {
    const g = attack(3);
    resolve(g, false);
    expect(g.state.seats[0]?.life).toBe(41);
  });

  test('a creature with no attack ability gives no counter', () => {
    const g = attack(1, BEAR.name);
    resolve(g, true);
    expect(quests(g)).toBe(1);
  });

  test.each([BENDER.name, BOTH.name])('%s: firebending and "enters or attacks" count', (name) => {
    const g = attack(1, name);
    resolve(g, true);
    expect(quests(g)).toBe(2);
  });
});
