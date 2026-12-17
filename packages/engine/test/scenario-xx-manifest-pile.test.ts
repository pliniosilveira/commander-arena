// "Exile all creature cards from target player's graveyard in a face-down pile, shuffle that pile, then manifest those cards." (Ghastly Conscription's shape: `exile` with `faceDown`,
// then `moveToZone` of the cards `moved` with `random` and `faceDownAs` `manifest`.) Pins: CR 406.3 (exiled face down), 701.24 (shuffle), 701.40a (manifest: a face-down 2/2 creature),
// 701.40e (one at a time), 110.2a (under the control of the player who manifests; the owner stays), 708.5 (nobody else may look), 115.1, 608.2b (target gone: fizzles), 800.4a (a player who
// leaves the game takes the cards they own with them). Cards are SYNTHETIC (src/cards/fixtures/synthetic-manifest-pile.ts, synthetic-manifest.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const PILE = 'SYNTHETIC Manifest Pile'; // sorcery {5}{B}{B}
const BRUTE = 'SYNTHETIC Manifest Brute'; // {3}{G} 4/4 Beast creature card
const FLIER = 'SYNTHETIC Manifest Flier'; // {1}{W} 1/3 flying creature card
const VARIABLE = 'SYNTHETIC Manifest Variable'; // {X}{G} creature card
const BOLT = 'SYNTHETIC Manifest Bolt'; // an instant, not a creature card
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;

function game(
  graves: readonly (readonly string[])[],
  seats: 2 | 3 = 2,
  seed = 1,
  mine: (b: Builder) => Builder = (b) => b,
): ScenarioGame {
  let b: Builder = scenario({ seats })
    .seed(seed)
    .seat(0)
    .life(20)
    .hand(PILE)
    .battlefield('Swamp', { count: 7 })
    .library(...FILLER);
  b = mine(b);
  for (let seat = 0; seat < seats; seat++) {
    b = b.seat(seat as 0 | 1 | 2).library(...FILLER);
    for (const name of graves[seat] ?? []) b = b.graveyard(name);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

const cast = (g: ScenarioGame, target: number) => {
  g.act(0).cast(PILE, { targets: [{ player: target }], pay: true });
  g.passAll();
};

describe('the card is valid', () => {
  test('it validates', () => {
    expect(validateCard(syntheticCard(PILE))).toEqual([]);
  });

  test('faceDown on exile is true and not with until, linked, atRandom or alsoMoved; random on a manifest only', () => {
    const card = syntheticCard(PILE);
    const messages = (patch: (effects: unknown[]) => unknown[]) => {
      const bad = {
        ...card,
        faces: card.faces.map((face) => ({
          ...face,
          spell: {
            ...face.spell,
            effect: {
              kind: 'sequence',
              effects: patch(
                (face.spell?.effect as { effects: unknown[] } | undefined)?.effects ?? [],
              ),
            },
          },
        })),
      };
      return validateCard(bad as never)
        .map((i) => i.message)
        .join('|');
    };
    const effect = syntheticCard(PILE).faces[0]?.spell?.effect;
    const parts = (effect as unknown as { effects: Record<string, unknown>[] }).effects;
    const exile = parts[0] ?? {};
    const move = parts[1] ?? {};
    expect(messages(() => [{ ...exile, faceDown: false }, move])).toMatch(/faceDown is true/);
    expect(messages(() => [{ ...exile, atRandom: true }, move])).toMatch(/faceDown is true/);
    expect(messages(() => [exile, { ...move, faceDownAs: undefined }])).toMatch(/random is true/);
    expect(messages(() => [exile, { ...move, to: 'hand' }])).toMatch(/random is true/);
    // A manifest of the cards `moved` is the one use of a face-down entry of a selector that is no choose.
    expect(messages(() => [exile, { ...move, objects: { kind: 'this' } }])).toMatch(/manifest/);
  });
});

describe('the pile (CR 406.3, 701.24, 701.40a)', () => {
  test('the creature cards of the target graveyard are manifested under the caster, the other cards stay', () => {
    const g = game([[], [BRUTE, FLIER, BOLT, 'Island']]);
    cast(g, 1);
    const manifested = Object.values(g.state.objects)
      .filter((o) => o.zone === 'battlefield' && o.faceDown !== undefined)
      .map((o) => o.id);
    expect(manifested).toHaveLength(2);
    for (const id of manifested) {
      const o = g.state.objects[id];
      expect(o?.faceDown?.by).toBe('manifest');
      expect(o?.owner).toBe(1);
      expect(o?.controller).toBe(0);
      expect(o?.tapped).toBe(false);
    }
    g.expect.noObject(BRUTE, { zone: 'graveyard' });
    g.expect.noObject(FLIER, { zone: 'graveyard' });
    g.expect.zone(BOLT, 'graveyard', { seat: 1 });
    g.expect.zone('Island', 'graveyard', { seat: 1 });
    expect(g.state.exile).toEqual([]);
    expect(g.state.seats[1]?.library.length).toBe(FILLER.length);
    for (const id of manifested) {
      g.expect.pt(id, 2, 2);
    }
    g.expect.invariants();
  });

  test('the target may be the caster: the cards come back under their control, face down', () => {
    const g = game([[BRUTE, 'Island']]);
    cast(g, 0);
    const o = g.state.objects[g.id(BRUTE)];
    expect(o?.zone).toBe('battlefield');
    expect(o?.faceDown?.by).toBe('manifest');
    g.expect.zone('Island', 'graveyard', { seat: 0 });
  });

  test('no creature card in the graveyard: nothing happens, and the spell is still cast', () => {
    const g = game([[], ['Island', BOLT]]);
    cast(g, 1);
    g.expect.zone(PILE, 'graveyard', { seat: 0 });
    expect(Object.values(g.state.objects).filter((o) => o.faceDown !== undefined)).toEqual([]);
    expect(g.state.exile).toEqual([]);
    g.expect.invariants();
  });

  test('the cards are in a random order: the seed decides, not the graveyard', () => {
    const names = [BRUTE, FLIER, VARIABLE, 'Grizzly Bears', 'Llanowar Elves', 'Serra Angel'];
    const orders = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const g = game([[], names], 2, seed);
      cast(g, 1);
      const entered = Object.values(g.state.objects)
        .filter((o) => o.zone === 'battlefield' && o.faceDown !== undefined)
        .sort((a, b) => a.timestamp - b.timestamp)
        .map((o) => o.card);
      expect(entered).toHaveLength(names.length);
      orders.add(entered.join(','));
    }
    expect(orders.size).toBeGreaterThan(1);
    // The same seed gives the same order.
    const again = (seed: number) => {
      const g = game([[], names], 2, seed);
      cast(g, 1);
      return Object.values(g.state.objects)
        .filter((o) => o.zone === 'battlefield' && o.faceDown !== undefined)
        .sort((a, b) => a.timestamp - b.timestamp)
        .map((o) => o.card)
        .join(',');
    };
    expect(again(5)).toBe(again(5));
  });

  test('they enter one at a time (CR 701.40e): another permanent sees each as a separate event', () => {
    const g = game([[], [BRUTE, FLIER]]);
    cast(g, 1);
    const entering = g.events.filter((e) => e.kind === 'zoneChanged' && e.toZone === 'battlefield');
    expect(entering).toHaveLength(2);
    for (const e of entering) expect('simultaneous' in e && e.simultaneous).toBeFalsy();
  });
});

describe('the exile of the pile (CR 406.3)', () => {
  test('the cards are exiled face down: marked, and nobody else sees which', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .hand('SYNTHETIC Manifest Pile Hider')
      .battlefield('Swamp', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .graveyard(BRUTE, FLIER)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('SYNTHETIC Manifest Pile Hider', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    const pile = Object.values(g.state.objects).filter((o) => o.zone === 'exile');
    expect(pile).toHaveLength(2);
    for (const o of pile) expect(o.exiledFaceDown).toBe(true);
    for (const viewer of [0, 1, 2] as const) {
      const names = g.view(viewer).exile.map((o) => o.name);
      expect(names).not.toContain(BRUTE);
      expect(names).not.toContain(FLIER);
    }
  });
});

describe('what the other players see (CR 708.5)', () => {
  test('the manifested cards show no name to the opponents and no card is left in exile', () => {
    const g = game([[], [BRUTE, FLIER]], 3);
    cast(g, 1);
    for (const viewer of [1, 2]) {
      const view = g.view(viewer as 1 | 2);
      expect(view.exile).toEqual([]);
      const names = view.battlefield.map((o) => o.name);
      expect(names).not.toContain(BRUTE);
      expect(names).not.toContain(FLIER);
    }
  });
});

describe('turning a manifested creature card face up (CR 701.40b)', () => {
  test('the controller pays its mana cost, the owner stays the owner; an {X} is 0', () => {
    const g = game([[], [VARIABLE]], 2, 1, (b) => b.battlefield('Forest', { count: 1 }));
    cast(g, 1);
    g.act(0).turnFaceUp(VARIABLE, { pay: true });
    const o = g.state.objects[g.id(VARIABLE)];
    expect(o?.faceDown).toBeUndefined();
    expect(o?.owner).toBe(1);
    expect(o?.controller).toBe(0);
    g.expect.invariants();
  });
});

describe('with three players', () => {
  test('only the graveyard of the target is emptied; the third seat is untouched', () => {
    const g = game([[], [BRUTE], [FLIER]], 3);
    cast(g, 2);
    g.expect.zone(BRUTE, 'graveyard', { seat: 1 });
    expect(g.state.objects[g.id(FLIER)]?.zone).toBe('battlefield');
    expect(g.state.objects[g.id(FLIER)]?.owner).toBe(2);
    expect(g.state.objects[g.id(FLIER)]?.controller).toBe(0);
  });

  test('a target that left the game before the spell resolved: it does nothing', () => {
    const g = game([[], [BRUTE], [FLIER]], 3);
    g.act(0).cast(PILE, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).concede();
    g.passAll();
    // The target is gone with its cards; the spell did nothing to the third seat's graveyard.
    g.expect.zone(FLIER, 'graveyard', { seat: 2 });
    expect(Object.values(g.state.objects).filter((o) => o.faceDown !== undefined)).toEqual([]);
  });

  test('when the caster leaves the game, a manifested card an opponent owns is exiled', () => {
    const g = game([[], [BRUTE], []], 3);
    cast(g, 1);
    const card = g.state.objects[g.id(BRUTE)]?.card;
    expect(g.state.objects[g.id(BRUTE)]?.zone).toBe('battlefield');
    g.act(0).concede();
    const after = Object.values(g.state.objects).filter((o) => o.card === card);
    expect(after.some((o) => o.zone === 'battlefield')).toBe(false);
    expect(after.some((o) => o.zone === 'exile')).toBe(true);
  });
});
