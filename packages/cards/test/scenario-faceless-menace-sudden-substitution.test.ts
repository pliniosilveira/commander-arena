// Faceless Menace deck (issue 202), Sudden Substitution read from its real Oracle text and run by the engine at three seats.
// "Split second. Exchange control of target noncreature spell and target creature. Then the spell's controller may choose new targets for it."
// Pins: CR 701.12a and 701.12b (the exchange, all or nothing; the same controller twice does nothing), CR 112.2 (a spell's controller is, by default, the player who put it on the
// stack), CR 608.3c and 110.2b (an Aura spell resolves under the control of the player who gained it), CR 115.7d (the new controller may choose new targets or keep them), CR 702.61a
// (split second: nothing can be cast in response).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SUBSTITUTION = real('Sudden Substitution');
const MANTLE = real('Spirit Mantle');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

/** Seat 0 holds `hand`, seat 1 the Substitution, seat 2 the Angel; seat 0 has the turn, casts and passes, so seat 1 may answer. */
function table(hand: readonly string[], seat0Board: readonly string[] = []): ScenarioGame {
  return scenario({ seats: 3 })
    .define(SUBSTITUTION)
    .define(MANTLE)
    .seat(0)
    .hand(...hand)
    .battlefield('Mountain', 'Plains', 'Plains', ...seat0Board)
    .library(...FILLER)
    .seat(1)
    .hand(SUBSTITUTION.name)
    .battlefield('Island', 'Island', 'Island', 'Island')
    .library(...FILLER)
    .seat(2)
    .battlefield(ANGEL)
    .library(...FILLER)
    .at('precombatMain')
    .build();
}

function asked(g: ScenarioGame) {
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
  return d;
}

describe('Sudden Substitution', () => {
  test('the card is valid and lowers to an exchange of the spell and the creature, then new targets for the spell', () => {
    expect(validateCard(SUBSTITUTION)).toEqual([]);
    const spell = SUBSTITUTION.faces[0]?.spell;
    expect(spell?.targets).toEqual([
      {
        id: 't1',
        what: {
          kind: 'object',
          filter: { zone: 'stack', stackKind: 'spell', notTypes: ['creature'] },
        },
      },
      {
        id: 't2',
        what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
      },
    ]);
    expect(spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'exchangeControl',
          first: { kind: 'target', id: 't1' },
          second: { kind: 'target', id: 't2' },
        },
        {
          kind: 'chooseNewTargets',
          spell: { kind: 'target', id: 't1' },
          chooser: 'spellController',
        },
      ],
    });
    expect(SUBSTITUTION.faces[0]?.abilities.some((a) => a.kind === 'keyword')).toBe(true);
  });

  test('the spell and the creature change hands; the new controller of the spell is asked and may move it', () => {
    const g = table([BOLT]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(SUBSTITUTION.name, { targets: [BOLT, ANGEL], pay: true });
    g.passAll();
    // Seat 0 controlled the Bolt, seat 2 the Angel: seat 2 now controls the Bolt on the stack, seat 0 the Angel.
    g.expect.zone(BOLT, 'stack', { seat: 2 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    const d = asked(g);
    expect(d.seat).toBe(2);
    expect(d.forCopy).toBe(true);
    expect(() => g.act(0).chooseTargets({ player: 1 })).toThrow();
    g.act(2).chooseTargets({ player: 0 });
    g.passAll();
    g.expect.life(0, 37);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the new controller may keep the targets as they are (CR 115.7d)', () => {
    const g = table([BOLT]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(SUBSTITUTION.name, { targets: [BOLT, ANGEL], pay: true });
    g.passAll();
    g.act(2).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('split second: no player can cast a spell in response (CR 702.61a)', () => {
    // Seat 0 keeps an Unsummon and an untapped Island: only split second keeps it from casting.
    const g = table([BOLT, 'Unsummon'], ['Island']);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    expect(g.legalActions(0).some((a) => a.kind === 'castSpell')).toBe(true);
    g.act(0).pass();
    g.act(1).cast(SUBSTITUTION.name, { targets: [BOLT, ANGEL], pay: true });
    expect(g.legalActions(0).some((a) => a.kind === 'castSpell')).toBe(false);
    expect(g.legalActions(2).some((a) => a.kind === 'castSpell')).toBe(false);
  });

  test('an Aura spell resolves attached to its target under the control of the player who gained it (CR 608.3c, 110.2b)', () => {
    const g = table([MANTLE.name], [BEARS]);
    g.act(0).cast(MANTLE.name, { targets: [BEARS], pay: true });
    g.act(0).pass();
    g.act(1).cast(SUBSTITUTION.name, { targets: [MANTLE.name, ANGEL], pay: true });
    g.passAll();
    g.expect.zone(MANTLE.name, 'stack', { seat: 2 });
    asked(g);
    g.act(2).chooseTargets(BEARS);
    g.passAll();
    g.expect.zone(MANTLE.name, 'battlefield', { seat: 2 });
    g.expect.attached(MANTLE.name, BEARS);
    g.expect.pt(BEARS, 3, 3);
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a spell and a creature controlled by one player are not exchanged, and the spell controller may still choose new targets', () => {
    const g = table([BOLT], [BEARS]);
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(SUBSTITUTION.name, { targets: [BOLT, BEARS], pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'stack', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(asked(g).seat).toBe(0);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.invariants();
  });
});
