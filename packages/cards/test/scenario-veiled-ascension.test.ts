// Veiled Ascension (a gap group of the Disguise deck), read from the golden corpus through the grammar and played with the scenario DSL.
// Pins: CR 614.12 and 122.6 ("Face-down creatures you control enter with a flying counter on them": the counter is on the creature as it enters, for the controller's own
// face-down creatures only), CR 122.1b (a flying counter gives flying), and the enters trigger that puts a flying counter on each face-down creature already there.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const VEIL = real('Veiled Ascension');
const CLOAKER = parsed('SYNTHETIC Veil Cloaker', 'Sorcery', 'Cloak the top card of your library.', {
  manaCost: '{0}',
});
const BEARS = 'Grizzly Bears';
const LANDS = (n: number) => Array.from({ length: n }, () => 'Plains');

const faceDownOf = (g: ReturnType<typeof build>, seat: number) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.faceDown !== undefined && o.controller === seat,
  );

const build = (veilOnBattlefield: boolean) =>
  scenario({ seats: 3 })
    .define(VEIL)
    .define(CLOAKER)
    .seat(0)
    .hand(CLOAKER.name, ...(veilOnBattlefield ? [] : [VEIL.name]))
    .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
    .battlefield(...(veilOnBattlefield ? [VEIL.name] : []))
    .library(BEARS, ...LANDS(3))
    .seat(1)
    .library(BEARS, ...LANDS(3))
    .seat(2)
    .library(BEARS, ...LANDS(3))
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('Veiled Ascension', () => {
  test('a creature cloaked while it is out enters with a flying counter and flies', () => {
    const g = build(true);
    g.act(0).cast(CLOAKER.name, { pay: true });
    g.passAll();
    const down = faceDownOf(g, 0);
    expect(down).toHaveLength(1);
    expect(down[0]?.counters.flying).toBe(1);
    g.expect.derived(down[0]?.id ?? 'none', { keywords: ['ward', 'flying'] });
    g.expect.invariants();
  });

  test('its enters trigger puts a flying counter on each face-down creature already there', () => {
    const g = build(false);
    g.act(0).cast(CLOAKER.name, { pay: true });
    g.passAll();
    expect(faceDownOf(g, 0)[0]?.counters.flying).toBeUndefined();
    g.act(0).cast(VEIL.name, { pay: true });
    g.passAll();
    expect(faceDownOf(g, 0)[0]?.counters.flying).toBe(1);
  });
});
