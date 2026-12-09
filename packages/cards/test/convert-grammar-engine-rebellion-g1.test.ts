// The Rebellion Rising deck, group 1 (issue 153): the real Oracle text of the cards, read through the grammar only, defined in an engine scenario and played through
// applyAction. "For Mirrodin!" (CR 702.163a; Kemba's Banner), "+1/+1 for each charge counter on this Equipment and has vigilance" (Mace of the Valiant) and the attach after the
// tokens of Goldwardens' Gambit (CR 608.2c, 701.3a). The Oracle lines are those of the cards (the deck-support workflow's card data); the near misses and the Equipment the Gambit
// attaches are SYNTHETIC. No ruling of any card was read: nothing below rests on one.
import { type CardDefinition, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const FILLER = Array.from({ length: 30 }, () => 'Island');
const BEARS = 'Grizzly Bears';

const BANNER = parsed(
  "Kemba's Banner",
  'Artifact — Equipment',
  'For Mirrodin! (When this Equipment enters, create a 2/2 red Rebel creature token, then attach this to it.)\nEquipped creature gets +1/+1 for each creature you control.\nEquip {2}{W}',
  { manaCost: '{3}{W}', colors: ['W'] },
);
const MACE = parsed(
  'Mace of the Valiant',
  'Artifact — Equipment',
  "Equipped creature gets +1/+1 for each charge counter on this Equipment and has vigilance. (Attacking doesn't cause it to tap.)\nWhenever a creature you control enters, put a charge counter on this Equipment.\nEquip {3}",
  { manaCost: '{2}{W}', colors: ['W'] },
);
const GAMBIT = parsed(
  "Goldwardens' Gambit",
  'Sorcery',
  'Affinity for Equipment (This spell costs {1} less to cast for each Equipment you control.)\nCreate five 2/2 red Rebel creature tokens. They gain haste until end of turn. For each of those tokens, you may attach an Equipment you control to it.',
  { manaCost: '{6}{R}{R}', colors: ['R'] },
);
const BLADE = parsed(
  'SYNTHETIC Gambit Blade',
  'Artifact — Equipment',
  'Equipped creature gets +2/+0.\nEquip {2}',
  { manaCost: '{1}' },
);
const BLADE_TWO = parsed(
  'SYNTHETIC Gambit Axe',
  'Artifact — Equipment',
  'Equipped creature gets +0/+2.\nEquip {2}',
  { manaCost: '{1}' },
);

const on = (...defs: CardDefinition[]) => {
  const b = scenario().seat(0);
  for (const d of defs) b.define(d);
  return b
    .library(...FILLER)
    .seat(1)
    .library(...FILLER);
};

const tokens = (g: { state: Parameters<typeof getView>[0] }) =>
  getView(g.state, 0).battlefield.filter((o) => o.isToken);

describe("Kemba's Banner (For Mirrodin!, CR 702.163a)", () => {
  const game = () =>
    on(BANNER)
      .seat(0)
      .hand(BANNER.name)
      .battlefield('Plains', { count: 4 })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the card is supported and the keyword is on it', () => {
    expect(BANNER.faces[0]?.abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'forMirrodin' },
    });
  });

  test('it enters, makes a 2/2 red Rebel token and attaches to it: the token is 3/3 (one creature, +1/+1)', () => {
    const g = game();
    g.act(0).cast(BANNER.name, { pay: true });
    g.passAll();
    const rebels = tokens(g);
    expect(rebels).toHaveLength(1);
    expect(rebels[0]).toMatchObject({ name: 'Rebel', colors: ['R'] });
    expect(rebels[0]?.subtypes).toEqual(['Rebel']);
    expect(rebels[0]).toMatchObject({ power: 3, toughness: 3 });
    expect(getView(g.state, 0).battlefield.find((o) => o.name === BANNER.name)?.attachedTo).toBe(
      rebels[0]?.id,
    );
    g.expect.invariants();
  });

  test('another creature of the controller makes the equipped Rebel bigger as the bonus is worked out', () => {
    const g = on(BANNER)
      .seat(0)
      .hand(BANNER.name)
      .battlefield('Plains', { count: 4 })
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BANNER.name, { pay: true });
    g.passAll();
    const rebel = tokens(g)[0];
    expect(rebel).toMatchObject({ power: 4, toughness: 4 });
    g.expect.invariants();
  });
});

describe('Mace of the Valiant (+1/+1 for each charge counter on this Equipment and has vigilance)', () => {
  const game = (counters: number) =>
    on(MACE)
      .seat(0)
      .battlefield(MACE.name, { attachedTo: BEARS, counters: { charge: counters } })
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the equipped creature gets +1/+1 for each charge counter and has vigilance', () => {
    const none = game(0);
    none.expect.pt(BEARS, 2, 2);
    none.expect.derived(BEARS, { keywords: ['vigilance'] });
    const three = game(3);
    three.expect.pt(BEARS, 5, 5);
    three.expect.derived(BEARS, { keywords: ['vigilance'] });
    three.expect.invariants();
  });

  test('the bonus follows the counters: a creature entering puts one on, and the equipped creature grows', () => {
    const g = on(MACE)
      .seat(0)
      .hand(BEARS)
      .battlefield('Forest', { count: 2 })
      .battlefield(MACE.name, { attachedTo: 'Serra Angel' })
      .battlefield('Serra Angel')
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.pt('Serra Angel', 4, 4);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters(MACE.name, { charge: 1 });
    g.expect.pt('Serra Angel', 5, 5);
    g.expect.invariants();
  });

  test('an Equipment that is not attached gives nothing, and a creature that is no longer equipped loses vigilance', () => {
    const g = on(MACE)
      .seat(0)
      .battlefield(MACE.name, { counters: { charge: 2 } })
      .battlefield(BEARS)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.expect.pt(BEARS, 2, 2);
    g.expect.derived(BEARS, { keywords: [] });
  });
});

describe("Goldwardens' Gambit (CR 608.2c, 701.3a)", () => {
  const game = (...equipment: string[]) =>
    on(GAMBIT, BLADE, BLADE_TWO)
      .seat(0)
      .hand(GAMBIT.name)
      .battlefield('Mountain', { count: 8 })
      .battlefield(...equipment)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('five 2/2 red Rebel tokens with haste until end of turn', () => {
    const g = game();
    g.act(0).cast(GAMBIT.name, { pay: true });
    g.passAll();
    const rebels = tokens(g);
    expect(rebels).toHaveLength(5);
    for (const r of rebels) {
      expect(r).toMatchObject({ name: 'Rebel', power: 2, toughness: 2, colors: ['R'] });
      g.expect.derived(r.id, { keywords: ['haste'] });
    }
    // With no Equipment to attach, nobody is asked.
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('for each token the controller may attach an Equipment they control to it: one Equipment, attached to the first token', () => {
    const g = game(BLADE.name);
    g.act(0).cast(GAMBIT.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(BLADE.name);
    const attachedTo = getView(g.state, 0).battlefield.find(
      (o) => o.name === BLADE.name,
    )?.attachedTo;
    const host = tokens(g).find((t) => t.id === attachedTo);
    expect(host).toMatchObject({ name: 'Rebel', power: 4, toughness: 2 });
    g.expect.invariants();
  });

  test('each token asks again: two Equipment go onto two different tokens', () => {
    const g = game(BLADE.name, BLADE_TWO.name);
    g.act(0).cast(GAMBIT.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(BLADE.name);
    g.act(0).choosePermanents(BLADE_TWO.name);
    g.act(0).choosePermanents();
    g.act(0).choosePermanents();
    g.act(0).choosePermanents();
    const view = getView(g.state, 0).battlefield;
    const blade = view.find((o) => o.name === BLADE.name);
    const axe = view.find((o) => o.name === BLADE_TWO.name);
    expect(blade?.attachedTo).not.toBeNull();
    expect(axe?.attachedTo).not.toBeNull();
    expect(blade?.attachedTo).not.toBe(axe?.attachedTo);
    g.expect.invariants();
  });

  test('"you may": declining for every token attaches nothing', () => {
    const g = game(BLADE.name);
    g.act(0).cast(GAMBIT.name, { pay: true });
    g.passAll();
    for (let i = 0; i < 5; i += 1) g.act(0).choosePermanents();
    g.expect.attached(BLADE.name, null);
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });
});

describe('For Mirrodin! on the other cards of the deck and on what is no Equipment', () => {
  const lines = (typeLine: string, text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Rebel Gear',
        manaCost: '{1}{W}',
        typeLine,
        oracleText: text,
      }),
    ).support.unparsed.map((u) => u.text);

  test("Glimmer Lens: the keyword line is read; only the attack trigger (another group's) is not", () => {
    const text =
      'For Mirrodin! (When this Equipment enters, create a 2/2 red Rebel creature token, then attach this to it.)\nWhenever equipped creature and at least one other creature attack, draw a card.\nEquip {1}{W}';
    const unparsed = lines('Artifact — Equipment', text);
    expect(unparsed.some((t) => t.startsWith('For Mirrodin!'))).toBe(false);
  });

  test('a creature with For Mirrodin! is not read (CR 702.163a: "this Equipment")', () => {
    expect(lines('Creature — Human', 'For Mirrodin!')).toEqual(['For Mirrodin!']);
  });
});
