// Ranks 2,500 to 3,000, group 6: Magewright's Stone. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, real, settle, table } from './convert-2500-g2-helpers';

const STONE = real("Magewright's Stone");
const PINGER = creature('Pinger', '{T}: ~ deals 1 damage to any target.', 1, 1, '{R}');
const ELF = creature('Elf', '{T}: Add {G}.', 1, 1, '{G}');
const HELPER = creature(
  'Helper',
  'Tap an untapped creature you control: You gain 1 life.',
  1,
  1,
  '{W}',
);
const LORD = creature('Lord', 'Other creatures you control have "{T}: Add {G}."', 2, 2, '{G}');
const BEAR = creature('Bear', '', 2, 2, '{1}{G}');

const board = () =>
  table([STONE, PINGER, ELF, HELPER, BEAR], (s) =>
    s
      .seat(0)
      .battlefield(STONE.name, 'Plains', ELF.name, HELPER.name, BEAR.name)
      .seat(2)
      .battlefield(PINGER.name, { tapped: true }),
  );

describe("Magewright's Stone", () => {
  test('untaps a creature with a {T} ability, a mana ability too, and no other creature', () => {
    const g = board();
    const refused = (name: string) =>
      expect(() => g.act(0).activate(STONE.name, { targets: [name], pay: true })).toThrow();
    refused(BEAR.name);
    const h = board();
    expect(() => h.act(0).activate(STONE.name, { targets: [HELPER.name], pay: true })).toThrow();
    const m = board();
    m.act(0).activate(STONE.name, { targets: [ELF.name], pay: true });
    settle(m);
    m.expect.invariants();
    const p = board();
    p.act(0).activate(STONE.name, { targets: [PINGER.name], pay: true });
    settle(p);
    p.expect.tapped(PINGER.name, false);
  });

  test('a {T} ability given by an effect counts', () => {
    const g = table([STONE, LORD, BEAR], (s) =>
      s.seat(0).battlefield(STONE.name, 'Plains', LORD.name, BEAR.name),
    );
    g.act(0).activate(STONE.name, { targets: [BEAR.name], pay: true });
    settle(g);
    g.expect.invariants();
  });
});
