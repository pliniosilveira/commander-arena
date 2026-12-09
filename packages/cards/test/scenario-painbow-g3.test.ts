// Painbow deck (issue 166), group G3: Abzan Charm, Duneblast, Echoing Truth, Archelos, Lagoon Mystic and Tiller Engine, read from the golden corpus through the grammar with no
// override and played with the scenario DSL. CR numbers are as the code cites them (rules text unchecked unless a comment says otherwise).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const CHARM = real('Abzan Charm');
const DUNEBLAST = real('Duneblast');
const TRUTH = real('Echoing Truth');
const ARCHELOS = real('Archelos, Lagoon Mystic');
const TILLER = real('Tiller Engine');
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('the cards are valid', () => {
  test.each([CHARM, DUNEBLAST, TRUTH, ARCHELOS, TILLER])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Abzan Charm: distribute two +1/+1 counters among one or two target creatures (CR 601.2d, 122.6)', () => {
  function build() {
    return scenario()
      .define(CHARM)
      .seat(0)
      .library(...LIBRARY)
      .hand(CHARM.name)
      .battlefield('Plains')
      .battlefield('Swamp')
      .battlefield('Forest')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Serra Angel', { label: 'angel' })
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('one counter on each of two targets', () => {
    const g = build();
    g.act(0).cast(CHARM.name).modes(2).targets(['mine', 'angel'], [1, 1]).pay();
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 1 });
    g.expect.counters('angel', { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('both counters on one target', () => {
    const g = build();
    g.act(0).cast(CHARM.name).modes(2).targets(['mine'], [2]).pay();
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 2 });
    g.expect.pt('mine', 4, 4);
    g.expect.counters('angel', {});
  });

  test('the division must give out exactly two, each target at least one', () => {
    const g = build();
    const handle = g.act(0).cast(CHARM.name).modes(2);
    expect(() => handle.targets(['mine', 'angel'], [1, 2])).toThrow();
  });

  test('another mode still works: exile a creature with power 3 or greater', () => {
    const g = build();
    g.act(0).cast(CHARM.name).modes(0).targets(['angel']).pay();
    g.passAll();
    g.expect.zone('Serra Angel', 'exile', { seat: 1 });
  });
});

describe('Duneblast: choose up to one creature, destroy the rest (CR 608.2d, 701.8a)', () => {
  function build() {
    const b = scenario({ seats: 3 })
      .define(DUNEBLAST)
      .seat(0)
      .library(...LIBRARY)
      .hand(DUNEBLAST.name)
      .battlefield('Plains', { count: 3 })
      .battlefield('Swamp', { count: 2 })
      .battlefield('Forest', { count: 2 })
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Serra Angel', { label: 'angel' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Giant Spider', { label: 'giant' })
      .at('precombatMain', { active: 0 })
      .build();
    return b;
  }

  test('the controller keeps one creature, whoever controls it; every other creature is destroyed', () => {
    const g = build();
    g.act(0).cast(DUNEBLAST.name).pay();
    g.passAll();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents('angel');
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('choosing none destroys every creature', () => {
    const g = build();
    g.act(0).cast(DUNEBLAST.name).pay();
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 2 });
  });

  test('it does not target: the controller may keep their own creature and the others still die', () => {
    const g = build();
    g.act(0).cast(DUNEBLAST.name).pay();
    g.passAll();
    g.act(0).choosePermanents('mine');
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 1 });
  });
});

describe('Echoing Truth: return the target and every other permanent with its name (CR 201.2, 400.3, 608.2c)', () => {
  function build() {
    return scenario({ seats: 3 })
      .define(TRUTH)
      .seat(0)
      .library(...LIBRARY)
      .hand(TRUTH.name)
      .battlefield('Island', { count: 2 })
      .battlefield('Grizzly Bears', { label: 'bears0' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'bears1' })
      .battlefield('Serra Angel', { label: 'angel' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'bears2' })
      .at('precombatMain', { active: 0 })
      .build();
  }

  test("every Grizzly Bears of any player goes to its owner's hand, and nothing else does", () => {
    const g = build();
    g.act(0).cast(TRUTH.name).targets(['bears1']).pay();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 2 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('a target with another name brings only itself', () => {
    const g = build();
    g.act(0).cast(TRUTH.name).targets(['angel']).pay();
    g.passAll();
    g.expect.zone('Serra Angel', 'hand', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 2 });
  });

  test('a land is not a legal target (nonland permanent)', () => {
    const g = build();
    const handle = g.act(0).cast(TRUTH.name);
    expect(() => handle.targets([{ name: 'Island', seat: 0 }])).toThrow();
  });
});

describe('Archelos, Lagoon Mystic: other permanents enter as it is, tapped or untapped (CR 611.3a, 614.12)', () => {
  const TAPLAND = parsed('SYNTHETIC Tapped Land', 'Land', '~ enters tapped.');

  function build(archelosTapped: boolean, active: 0 | 1 = 0) {
    return scenario({ seats: 3 })
      .define(ARCHELOS)
      .define(TAPLAND)
      .seat(0)
      .library(...LIBRARY)
      .hand('Mountain', TAPLAND.name, 'Grizzly Bears')
      .battlefield('Forest', { count: 2 })
      .battlefield(ARCHELOS.name, { label: 'archelos', tapped: archelosTapped })
      .seat(1)
      .library(...LIBRARY)
      .hand('Island')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active })
      .build();
  }

  test('while it is tapped a land you play enters tapped', () => {
    const g = build(true);
    g.act(0).playLand('Mountain');
    g.expect.tapped('Mountain', true);
  });

  test('while it is tapped a creature spell resolves into a tapped creature', () => {
    const g = build(true);
    g.act(0).cast('Grizzly Bears').pay();
    g.passAll();
    g.expect.tapped('Grizzly Bears', true);
  });

  test('while it is untapped a land that enters tapped enters untapped instead', () => {
    const g = build(false);
    g.act(0).playLand(TAPLAND.name);
    g.expect.tapped(TAPLAND.name, false);
  });

  test('while it is untapped an ordinary land enters untapped', () => {
    const g = build(false);
    g.act(0).playLand('Mountain');
    g.expect.tapped('Mountain', false);
  });

  test('a land that enters tapped on its own stays tapped while Archelos is tapped', () => {
    const g = build(true);
    g.act(0).playLand(TAPLAND.name);
    g.expect.tapped(TAPLAND.name, true);
  });

  test("it affects every player: an opponent's land enters tapped too (it is tapped)", () => {
    const g = build(true, 1);
    g.act(1).playLand('Island');
    g.expect.tapped('Island', true);
  });

  test('it does not affect itself: it enters untapped when no other Archelos is there', () => {
    const g = scenario()
      .define(ARCHELOS)
      .seat(0)
      .library(...LIBRARY)
      .hand(ARCHELOS.name)
      .battlefield('Island')
      .battlefield('Swamp')
      .battlefield('Forest')
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(ARCHELOS.name).pay();
    g.passAll();
    g.expect.tapped(ARCHELOS.name, false);
  });
});

describe('Tiller Engine: a land you control enters tapped, choose one (CR 603.6a, 614.1c, 700.2)', () => {
  const TAPLAND = parsed('SYNTHETIC Tapped Land', 'Land', '~ enters tapped.');
  const THEIRS = parsed('SYNTHETIC Their Tapped Land', 'Land', '~ enters tapped.');

  function build(active: 0 | 1 = 0) {
    return scenario({ seats: 3 })
      .define(TILLER)
      .define(TAPLAND)
      .define(THEIRS)
      .seat(0)
      .library(...LIBRARY)
      .hand(TAPLAND.name, 'Mountain')
      .battlefield(TILLER.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Serra Angel', { label: 'angel' })
      .hand(THEIRS.name)
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .at('precombatMain', { active })
      .build();
  }

  test('untap that land', () => {
    const g = build();
    g.act(0).playLand(TAPLAND.name);
    g.expect.tapped(TAPLAND.name, true);
    g.act(0).chooseModes(0);
    g.passAll();
    g.expect.tapped(TAPLAND.name, false);
    g.expect.tapped('angel', false);
  });

  test('tap target nonland permanent an opponent controls', () => {
    const g = build();
    g.act(0).playLand(TAPLAND.name);
    g.act(0).chooseModes(1);
    g.act(0).chooseTargets('angel');
    g.passAll();
    g.expect.tapped('angel', true);
    g.expect.tapped(TAPLAND.name, true);
  });

  test('a land that enters untapped does not trigger it', () => {
    const g = build();
    g.act(0).playLand('Mountain');
    g.expect.stack([]);
  });

  test('the land of another player entering tapped does not trigger it', () => {
    const g = build(1);
    g.act(1).playLand(THEIRS.name);
    g.expect.stack([]);
  });
});
