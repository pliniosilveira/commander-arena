// Parsed text is only worth something if the engine runs it as written. These tests import SYNTHETIC Gates through the grammar (never through a
// fixture) and play them in an engine scenario: "Gates you control enter untapped" applies to the Gate's own entering (CR 614.12) and
// "one mana of any color/type that a Gate you control could produce" reads only the lands of that subtype (CR 106.7). Every card name starts with
// "SYNTHETIC"; the wording is that of the real Gate lands of the deck, names replaced by ~. No real card's text is claimed.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const gate = (name: string, text: string) => parsed(name, 'Land — Gate', text);

/** The colors (or '-' for none) the card's ability of that index is offered for, seat 0. */
function offered(g: ScenarioGame, name: string, abilityIndex: number): string[] {
  const id = g.id({ name, seat: 0 });
  return g
    .legalActions(0)
    .flatMap((a) =>
      a.kind === 'activateAbility' && a.source === id && a.abilityIndex === abilityIndex
        ? [a.color ?? '-']
        : [],
    );
}

describe('"Gates you control enter untapped." on a Gate (CR 614.12)', () => {
  const door = () =>
    gate(
      'SYNTHETIC Parsed Door',
      'Gates you control enter untapped.\n{T}: Add {C}.\n{T}: Add one mana of any color that a Gate you control could produce.',
    );
  const slowGate = () => gate('SYNTHETIC Parsed Slow Gate', '~ enters tapped.\n{T}: Add {G}.');
  const slowLand = () =>
    parsed('SYNTHETIC Parsed Slow Land', 'Land', '~ enters tapped.\n{T}: Add {R}.');

  test('a Gate that enters tapped is tapped when no such effect is out', () => {
    const d = door();
    const s = slowGate();
    const g = scenario().define(d).define(s).seat(0).hand(d.name, s.name).build();
    g.act(0).playLand(s.name);
    g.expect.tapped(s.name, true);
  });

  test('the Gate with the effect enters untapped itself (its own entering, CR 614.12)', () => {
    const d = door();
    const g = scenario().define(d).seat(0).hand(d.name).build();
    g.act(0).playLand(d.name);
    g.expect.tapped(d.name, false);
  });

  test('a Gate that says it enters tapped and has the effect itself enters untapped (CR 614.12)', () => {
    const t = gate(
      'SYNTHETIC Parsed Both',
      '~ enters tapped.\nGates you control enter untapped.\n{T}: Add {C}.',
    );
    const g = scenario().define(t).seat(0).hand(t.name).build();
    g.act(0).playLand(t.name);
    g.expect.tapped(t.name, false);
  });

  test('other Gates enter untapped while it is out; a land that is not a Gate still enters tapped', () => {
    const d = door();
    const s = slowGate();
    const l = slowLand();
    const g = scenario()
      .define(d)
      .define(s)
      .define(l)
      .seat(0)
      .battlefield(d.name)
      .hand(s.name, l.name)
      .build();
    g.act(0).playLand(s.name);
    g.expect.tapped(s.name, false);
    const g2 = scenario().define(d).define(l).seat(0).battlefield(d.name).hand(l.name).build();
    g2.act(0).playLand(l.name);
    g2.expect.tapped(l.name, true);
  });

  test('it makes the colors that Gates you control could produce, and not those of other lands', () => {
    const d = door();
    const s = slowGate();
    const g = scenario().define(d).define(s).seat(0).battlefield(d.name, s.name, 'Island').build();
    expect(offered(g, d.name, 2)).toEqual(['G']);
    g.expect.illegal(0, { tap: d.name, ability: 2, color: 'U' });
  });
});

describe('"Add one mana of any type that a Gate you control could produce." (CR 106.1b, 106.7)', () => {
  const plaza = () =>
    gate(
      'SYNTHETIC Parsed Plaza',
      '{T}: Add {C}.\n{T}: Add one mana of any type that a Gate you control could produce.',
    );
  const gold = () => gate('SYNTHETIC Parsed Gold Gate', '{T}: Add {W} or {B}.');

  test('colors and colorless of the Gates, not of an Island', () => {
    const p = plaza();
    const o = gold();
    const g = scenario().define(p).define(o).seat(0).battlefield(p.name, o.name, 'Island').build();
    expect(offered(g, p.name, 1).sort()).toEqual(['B', 'C', 'W']);
    g.expect.illegal(0, { tap: p.name, ability: 1, color: 'U' });
    g.act(0).tapForMana(p.name, { ability: 1, color: 'B' });
    g.expect.pool(0, 'B');
  });

  test('with no other Gate it could produce what the Plaza itself could, which is colorless only', () => {
    const p = plaza();
    const g = scenario().define(p).seat(0).battlefield(p.name, 'Island').build();
    expect(offered(g, p.name, 1)).not.toContain('U');
  });
});
