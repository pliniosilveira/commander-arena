// Airbender Ascension: its REAL Oracle text through the grammar with no override, played through applyAction. Airbend exiles and lets the owner cast it for {2} (CR 701.65a); four quest counters blink a creature.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const ASCENSION = real('Airbender Ascension');
const BEAR = creature('Bear', '', 2, 2, '{4}');

const zone = (g: ReturnType<typeof table>, name: string) =>
  Object.values(g.state.objects).find(
    (o) =>
      g.state.definitions[g.state.cards[o.card ?? '']?.definition ?? '']?.faces[0]?.name === name,
  )?.zone;

describe('Airbender Ascension', () => {
  test.each([3, 4])(
    '%i seats: the entry airbends a creature its owner may cast for {2}',
    (seats) => {
      const g = table(
        [ASCENSION, BEAR],
        (b) =>
          b
            .seat(0)
            .battlefield('Plains', 'Plains')
            .hand(ASCENSION.name)
            .seat(1)
            .battlefield(BEAR.name, 'Plains', 'Plains'),
        seats,
      );
      g.act(0).cast(ASCENSION.name, { pay: true });
      for (let i = 0; i < seats; i += 1) g.act(i as 0).pass();
      g.act(0).chooseTargets(BEAR.name);
      settle(g);
      expect(zone(g, BEAR.name)).toBe('exile');
      g.advanceTo('precombatMain', { turn: 4 });
      g.act(1).cast(BEAR.name, { alternative: 'airbend', pay: true });
      settle(g);
      expect(zone(g, BEAR.name)).toBe('battlefield');
    },
  );

  test('"up to one": no target is allowed', () => {
    const g = table([ASCENSION, BEAR], (b) =>
      b.seat(0).battlefield('Plains', 'Plains').hand(ASCENSION.name).seat(1).battlefield(BEAR.name),
    );
    g.act(0).cast(ASCENSION.name, { pay: true });
    for (const s of [0, 1, 2] as const) g.act(s).pass();
    g.act(0).chooseTargets();
    settle(g);
    expect(zone(g, BEAR.name)).toBe('battlefield');
  });

  test('with four quest counters it blinks a creature of mine at my end step', () => {
    const g = table([ASCENSION, BEAR], (b) =>
      b
        .seat(0)
        .battlefield(ASCENSION.name, { counters: { quest: 4 } })
        .battlefield(BEAR.name),
    );
    const bear = () =>
      g.state.battlefield
        .map((id) => g.state.objects[id])
        .find(
          (o) =>
            o?.card !== null &&
            o.id !== undefined &&
            g.state.definitions[g.state.cards[o.card]?.definition ?? '']?.faces[0]?.name ===
              BEAR.name,
        );
    const before = bear()?.id;
    g.advanceTo('end');
    g.act(0).chooseTargets(BEAR.name);
    settle(g);
    expect(bear()?.id).not.toBe(before);
    expect(zone(g, BEAR.name)).toBe('battlefield');
  });
});
