// A merged permanent and the layer system (CR 730.2a, 613.2, 613.7, 707.2, 704.5g, 704.5j): the merge is a copiable effect (layer 1) whose timestamp is the time the objects merged, so
// a copy effect that came before it is overridden over (or kept under, with the new abilities added) and one that comes after replaces everything; a copy of a merged permanent has the
// values of the merged permanent (CR 707.2: the characteristics of the top component and the abilities of every component); the characteristics are the top component's for the legend
// rule and for lethal damage. Cards are SYNTHETIC (src/cards/fixtures/synthetic-mutate.ts, synthetic-ward.ts for the copy effect) except the real filler cards.
import { describe, expect, test } from 'vitest';
import { getView } from '../src/index';
import { scenario } from '../src/testing/index';

const DRAKE = 'SYNTHETIC Mutate Drake'; // 4/4 flying
const WOLF = 'SYNTHETIC Mutate Wolf'; // 2/2 trample, mutate {1}{G}
const IMP = 'SYNTHETIC Mutate Imp'; // 1/1 haste, mutate {R}
const LEGEND = 'SYNTHETIC Mutate Legend'; // legendary 3/3
const LORD = 'SYNTHETIC Mutate Lord'; // 1/3, other creatures you control get +1/+1
const BEARS = 'Grizzly Bears';
const SHIFT = 'SYNTHETIC Doppel Shift'; // target creature becomes a copy of another target creature until end of turn

const view = (g: ReturnType<ReturnType<typeof scenario>['build']>, name: string) =>
  getView(g.state, 0).battlefield.find((o) => o.name === name);

describe('a copy of a merged permanent (CR 707.2, 730.2a)', () => {
  test('it has the characteristics of the top component and the abilities of every component', () => {
    const g = scenario()
      .seat(0)
      .hand(SHIFT)
      .battlefield('Island', 'Island')
      .battlefield(DRAKE, { label: 'drake', merged: ['wolf'] })
      .battlefield(WOLF, { label: 'wolf' })
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .build();
    g.act(0).cast(SHIFT, { targets: ['bears', 'drake'], pay: true });
    g.passAll();
    g.expect.pt('bears', 4, 4);
    // Two permanents are named the Drake now: the merged one and the copy (a copy of a merged permanent is not merged itself, CR 707.2).
    const drakes = getView(g.state, 0).battlefield.filter((o) => o.name === DRAKE);
    expect(drakes).toHaveLength(2);
    for (const d of drakes)
      expect(d.keywords).toEqual(expect.arrayContaining(['flying', 'trample']));
    expect(drakes.filter((d) => d.mergedCards !== undefined)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('a copy effect and a merge are applied in timestamp order (CR 730.2a, 613.7)', () => {
  const setup = () =>
    scenario()
      .seat(0)
      .hand(SHIFT, WOLF)
      .battlefield('Island', 'Island')
      .battlefield('Forest', { count: 2 })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(IMP, { label: 'imp' })
      .seat(1)
      .build();

  test('a copy effect before the merge: over, the merged permanent is the new card with the copied abilities too', () => {
    const g = setup();
    g.act(0).cast(SHIFT, { targets: ['bears', 'imp'], pay: true });
    g.passAll();
    // The Bears are a copy of the Imp now: a 1/1 with haste.
    expect(view(g, IMP)?.keywords).toContain('haste');
    g.act(0).cast(WOLF, { alternative: 'mutate', targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).chooseOption('over');
    const merged = getView(g.state, 0).battlefield.find((o) => o.mergedCards !== undefined);
    expect(merged?.name).toBe(WOLF);
    g.expect.pt('bears', 2, 2);
    // The new component's abilities and those the permanent had, the copied haste among them.
    expect(merged?.keywords).toEqual(expect.arrayContaining(['trample', 'haste']));
    g.expect.invariants();
  });

  test('a copy effect before the merge: under, the copied characteristics stay and the new abilities are added', () => {
    const g = setup();
    g.act(0).cast(SHIFT, { targets: ['bears', 'imp'], pay: true });
    g.passAll();
    g.act(0).cast(WOLF, { alternative: 'mutate', targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).chooseOption('under');
    const merged = getView(g.state, 0).battlefield.find((o) => o.mergedCards !== undefined);
    expect(merged?.name).toBe(IMP);
    g.expect.pt('bears', 1, 1);
    expect(merged?.keywords).toEqual(expect.arrayContaining(['trample', 'haste']));
  });

  test('a copy effect after the merge replaces everything: the merged permanent is then a plain copy, with no component abilities', () => {
    const g = scenario()
      .seat(0)
      .hand(SHIFT)
      .battlefield('Island', 'Island')
      .battlefield(WOLF, { label: 'wolf', merged: ['bears'] })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(LEGEND, { label: 'legend' })
      .seat(1)
      .build();
    g.act(0).cast(SHIFT, { targets: ['wolf', 'legend'], pay: true });
    g.passAll();
    const became = getView(g.state, 0).battlefield.find((o) => o.mergedCards !== undefined);
    expect(became?.name).toBe(LEGEND);
    expect(became?.keywords ?? []).not.toContain('trample');
    g.expect.invariants();
  });
});

describe('the abilities of an under component are there (CR 702.140e)', () => {
  test('a static ability of the card under another card works', () => {
    const g = scenario()
      .seat(0)
      .battlefield(BEARS, { label: 'top', merged: ['lord'] })
      .battlefield(LORD, { label: 'lord' })
      .battlefield(IMP)
      .seat(1)
      .build();
    // The permanent is the Bears on top (2/2) and has the Lord's ability: the Imp is a 2/2.
    g.expect.pt(IMP, 2, 2);
    g.expect.pt(BEARS, 2, 2);
  });
});

describe('the legend rule reads the top component (CR 730.2a, 704.5j)', () => {
  test('a legendary card on top makes the merged permanent legendary: a second legendary permanent of that name is a duplicate', () => {
    const g = scenario()
      .seat(0)
      .battlefield(LEGEND, { label: 'a', merged: ['bears'] })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(LEGEND, { label: 'b' })
      .seat(1)
      .build();
    g.act(0).pass();
    const d = g.state.pending;
    expect(d?.kind === 'choosePermanent' && d.purpose).toBe('legendRule');
  });

  test('a legendary card under another card does not: the permanent is not legendary', () => {
    const g = scenario()
      .seat(0)
      .battlefield(BEARS, { label: 'a', merged: ['legend'] })
      .battlefield(LEGEND, { label: 'legend' })
      .battlefield(LEGEND, { label: 'b' })
      .seat(1)
      .build();
    g.act(0).pass();
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
    expect(view(g, BEARS)?.supertypes ?? []).not.toContain('legendary');
  });
});

describe('damage and toughness read the top component (CR 730.2a, 704.5g)', () => {
  test('a 1/1 on top of a 4/4 dies to 1 damage; a 4/4 on top of a 1/1 survives 3', () => {
    const small = scenario()
      .seat(0)
      .battlefield(IMP, { label: 'imp', merged: ['drake'] })
      .battlefield(DRAKE, { label: 'drake' })
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .build();
    small.pass(0);
    small.act(1).cast('Lightning Bolt', { targets: ['imp'], pay: true });
    small.passAll();
    small.expect.zone(IMP, 'graveyard', { seat: 0 });
    small.expect.zone(DRAKE, 'graveyard', { seat: 0 });
    const big = scenario()
      .seat(0)
      .battlefield(DRAKE, { label: 'drake', merged: ['imp'] })
      .battlefield(IMP, { label: 'imp' })
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .build();
    big.pass(0);
    big.act(1).cast('Lightning Bolt', { targets: ['drake'], pay: true });
    big.passAll();
    big.expect.zone(DRAKE, 'battlefield', { seat: 0 });
    big.expect.pt(DRAKE, 4, 4);
  });
});
