// Fuse (CR 702.102): a split card with Fuse in its owner's hand may be cast as both halves at once (CR
// 702.102a). The fused split spell has the combined characteristics of both halves (CR 702.102b,
// 709.4d), pays both mana costs, has the targets of both halves, and its controller follows the left
// half's instructions, then the right's (CR 702.102d). Cards are SYNTHETIC (synthetic-layouts.ts).
import { describe, expect, test } from 'vitest';
import {
  type Action,
  checkInvariants,
  getLegalActions,
  manaValue,
  validateCard,
} from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { viewOf } from './layout-helpers';

// Flare {R} instant, 2 damage to target creature; Rust {1}{W} instant, destroy target artifact. Both name their target t1.
const FLARE = 'SYNTHETIC Flare // Rust';

const casts = (g: ScenarioGame, seat: 0 | 1 = 0): Action[] =>
  getLegalActions(g.state, seat).filter((a) => a.kind === 'castSpell');

const build = () =>
  scenario()
    .seat(0)
    .hand(FLARE)
    .battlefield('Mountain', 'Plains', 'Plains')
    .seat(1)
    .battlefield('Grizzly Bears', { label: 'bears' })
    .battlefield('Sol Ring', { label: 'ring' })
    .build();

describe('the options (CR 702.102a)', () => {
  test('each half and both halves, the fused option without a face', () => {
    const g = build();
    const id = g.id(FLARE);
    expect(casts(g)).toEqual([
      { kind: 'castSpell', object: id, face: 0 },
      { kind: 'castSpell', object: id, face: 1 },
      { kind: 'castSpell', object: id, fused: true },
    ]);
    g.expect.legal(0, { cast: FLARE, fused: true });
  });

  test('not offered without mana for both costs or without a legal target for each half', () => {
    const poor = scenario()
      .seat(0)
      .hand(FLARE)
      .battlefield('Mountain', 'Plains')
      .seat(1)
      .battlefield('Grizzly Bears', 'Sol Ring')
      .build();
    poor.expect.illegal(0, { cast: FLARE, fused: true });
    const noArtifact = scenario()
      .seat(0)
      .hand(FLARE)
      .battlefield('Mountain', 'Plains', 'Plains')
      .seat(1)
      .battlefield('Grizzly Bears')
      .build();
    noArtifact.expect.illegal(0, { cast: FLARE, fused: true });
    noArtifact.expect.legal(0, { cast: FLARE, face: 0 });
    const noCreature = scenario()
      .seat(0)
      .hand(FLARE)
      .battlefield('Mountain', 'Plains', 'Plains')
      .seat(1)
      .battlefield('Sol Ring')
      .build();
    noCreature.expect.illegal(0, { cast: FLARE, fused: true });
  });

  test('only from the hand: never from the graveyard or exile, and never for another cost', () => {
    for (const zone of ['graveyard', 'exile'] as const) {
      const g = scenario()
        .seat(0)
        [zone](FLARE)
        .battlefield('Mountain', 'Plains', 'Plains')
        .seat(1)
        .battlefield('Grizzly Bears', 'Sol Ring')
        .build();
      expect(casts(g).filter((a) => a.kind === 'castSpell' && a.fused === true)).toEqual([]);
    }
    const g = build();
    expect(
      getLegalActions(g.state, 0).filter(
        (a) => a.kind === 'castSpell' && a.fused === true && a.alternative !== undefined,
      ),
    ).toEqual([]);
    g.expect.illegal(0, { cast: FLARE, fused: true, alternative: 'free' });
  });

  test('a card that is not a split card with Fuse has no fused option', () => {
    const g = scenario()
      .seat(0)
      .hand('SYNTHETIC Singe // Mend')
      .battlefield('Mountain', 'Plains', 'Plains')
      .seat(1)
      .battlefield('Grizzly Bears')
      .build();
    g.expect.illegal(0, { cast: 'SYNTHETIC Singe // Mend', fused: true });
  });
});

describe('the fused spell on the stack (CR 702.102b, 709.4d)', () => {
  test('has the combined name, mana cost, colors and mana value, and both halves are paid', () => {
    const g = build();
    g.act(0).cast(FLARE, { fused: true, targets: ['bears', 'ring'], pay: true });
    const v = viewOf(g, FLARE);
    expect(v.zone).toBe('stack');
    expect(v.name).toBe('Flare // Rust');
    expect(v.manaCost).toEqual(['R', '1', 'W']);
    expect(manaValue(v.manaCost ?? [])).toBe(3);
    expect(v.colors).toEqual(['W', 'R']);
    expect(v.face).toBe(0);
    expect(g.find({ name: 'Plains', zone: 'battlefield' }).every((o) => o.tapped)).toBe(true);
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).every((o) => o.tapped)).toBe(true);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('both halves resolve, the left one first', () => {
    const g = build();
    g.act(0).cast(FLARE, { fused: true, targets: ['bears', 'ring'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    // CR 702.102d: the left half's instructions, then the right's.
    g.expect.eventLog([
      { kind: 'damageDealt' },
      { kind: 'zoneChanged', fromZone: 'battlefield', toZone: 'graveyard' },
    ]);
    g.expect.noEvent({ kind: 'zoneChanged', fromZone: 'stack', toZone: 'battlefield' });
    // It is a split card again in the graveyard, no longer fused.
    g.expect.zone(FLARE, 'graveyard', { seat: 0 });
    expect(g.object(FLARE).fused).toBeUndefined();
    expect(viewOf(g, FLARE).name).toBe('Flare // Rust');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('a half with an illegal target does nothing; the other half still resolves (CR 608.2b)', () => {
    const g = scenario()
      .seat(0)
      .hand(FLARE)
      .battlefield('Mountain', 'Plains', 'Plains')
      .seat(1)
      .hand('Murder')
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield('Sol Ring', { label: 'ring' })
      .battlefield('Swamp', 'Swamp', 'Swamp')
      .build();
    g.act(0).cast(FLARE, { fused: true, targets: ['bears', 'ring'], pay: true });
    g.pass(0);
    // The Bears die in response: the left half has no legal target, the right half still does.
    g.act(1).cast('Murder', { targets: ['bears'], pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    g.expect.zone(FLARE, 'graveyard', { seat: 0 });
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test('with every target illegal the spell does nothing and goes to the graveyard as a split card', () => {
    const hulk = 'SYNTHETIC Energy Unearth Hulk'; // an artifact creature: the target of both halves
    const g = scenario()
      .seat(0)
      .hand(FLARE)
      .battlefield('Mountain', 'Plains', 'Plains')
      .seat(1)
      .hand('Murder')
      .battlefield(hulk, 'Swamp', 'Swamp', 'Swamp')
      .build();
    g.act(0).cast(FLARE, { fused: true, targets: [hulk, hulk], pay: true });
    g.pass(0);
    g.act(1).cast('Murder', { targets: [hulk], pay: true });
    g.passAll();
    g.expect.zone(hulk, 'graveyard', { seat: 1 });
    g.expect.zone(FLARE, 'graveyard', { seat: 0 });
    expect(g.object(FLARE).fused).toBeUndefined();
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('the card as a whole', () => {
  test('the synthetic Fuse card validates', () => {
    const g = scenario().seat(0).hand(FLARE).seat(1).build();
    const def = Object.values(g.state.definitions).find((d) => d?.name === FLARE);
    expect(def).toBeDefined();
    if (def !== undefined) expect(validateCard(def)).toEqual([]);
  });
});
