// Vault 13: Dweller's Journey (Science! Fallout deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, reads as supported, and is
// played through the engine with three and four seats.
// Pins: CR 115.1, 601.2c ("for each player, exile up to one other target ... that player controls": at most one target of each player, the controller included, nobody has to be
// chosen, never the Saga itself), CR 610.3 ("until ~ leaves the battlefield"), CR 607.2a (cards exiled with the Saga), CR 110.2a (chapter III returns them under their owners'
// control), CR 401.4 (the rest go to the bottom of their owners' libraries, each owner ordering theirs), CR 714 (the chapters).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const VAULT = real("Vault 13: Dweller's Journey");
const CHARM = parsed('SYNTHETIC Vault Charm', 'Enchantment', '', { manaCost: '{1}' });
const BEARS = 'Grizzly Bears';
const LIB = Array.from({ length: 12 }, () => 'Plains');

test('the card is valid', () => expect(validateCard(VAULT)).toEqual([]));

const ZAP = parsed('SYNTHETIC Vault Zap', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{W}',
  colors: ['W'],
});

type Game = ReturnType<typeof table>;

/** `seats` players; seat 0 casts the Saga with a creature and an enchantment of its own, and each other seat has one of each. */
function table(seats: 3 | 4) {
  const b = scenario({ seats }).define(VAULT).define(CHARM).define(ZAP);
  b.seat(0)
    .library(...LIB)
    .hand(VAULT.name, ZAP.name)
    .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
    .battlefield(BEARS, { label: 'bears0' })
    .battlefield(CHARM.name, { label: 'charm0' });
  for (let seat = 1; seat < seats; seat += 1) {
    b.seat(seat)
      .library(...LIB)
      .battlefield(BEARS, { label: `bears${seat}` })
      .battlefield(CHARM.name, { label: `charm${seat}` });
  }
  return b.at('precombatMain', { active: 0 }).build();
}

/** The Saga is cast and chapter I waits for its targets. */
function cast(seats: 3 | 4): Game {
  const g = table(seats);
  g.act(0).cast(VAULT.name, { pay: true });
  g.passAll();
  return g;
}

/** Chapter I has exiled the creature of every seat. */
function exiledBears(seats: 3 | 4): Game {
  const g = cast(seats);
  g.act(0).chooseTargets(...Array.from({ length: seats }, (_, s) => `bears${s}`));
  g.passAll();
  return g;
}

/** Plays to the next turn of seat 0 and resolves the chapter ability that triggers there. */
function nextChapter(g: Game, seats: number): void {
  g.advanceTo('precombatMain', { turn: g.state.turn.number + seats });
  g.passAll();
}

/** The zone of the card `name` that `seat` owns (each seat has one of each). */
const nameOf = (g: Game, o: { readonly card: string | null }): string | undefined => {
  const instance =
    o.card === null ? undefined : g.state.cards[o.card as keyof typeof g.state.cards];
  return instance === undefined ? undefined : g.state.definitions[instance.definition]?.name;
};
const zoneOf = (g: Game, name: string, seat: number) =>
  Object.values(g.state.objects).find((o) => o.owner === seat && nameOf(g, o) === name)?.zone;

describe.each([3, 4] as const)('%i seats', (seats) => {
  test('chapter I exiles up to one creature or enchantment of each player, the controller included', () => {
    const g = cast(seats);
    g.act(0).chooseTargets(
      'bears0',
      ...Array.from({ length: seats - 1 }, (_, i) => `charm${i + 1}`),
    );
    g.passAll();
    expect(zoneOf(g, BEARS, 0)).toBe('exile');
    expect(zoneOf(g, CHARM.name, 0)).toBe('battlefield');
    for (let seat = 1; seat < seats; seat += 1) {
      expect(zoneOf(g, CHARM.name, seat)).toBe('exile');
      expect(zoneOf(g, BEARS, seat)).toBe('battlefield');
    }
    g.expect.invariants();
  });

  test('nobody has to be chosen, and two targets of one player are not allowed', () => {
    const g = cast(seats);
    expect(() => g.act(0).chooseTargets('bears1', 'charm1')).toThrow();
    g.act(0).chooseTargets('bears1');
    g.passAll();
    expect(zoneOf(g, BEARS, 1)).toBe('exile');
    expect(zoneOf(g, BEARS, 0)).toBe('battlefield');
    expect(zoneOf(g, CHARM.name, 1)).toBe('battlefield');
    g.expect.invariants();
  });

  test('"other": the Saga itself is not a legal target', () => {
    const g = cast(seats);
    expect(() => g.act(0).chooseTargets(VAULT.name)).toThrow();
    g.act(0).chooseTargets('charm0');
    g.passAll();
    expect(zoneOf(g, CHARM.name, 0)).toBe('exile');
    expect(zoneOf(g, VAULT.name, 0)).toBe('battlefield');
  });

  test('chapter II: you gain 2 life and scry 2', () => {
    const g = exiledBears(seats);
    const life = g.state.seats[0]?.life ?? 0;
    nextChapter(g, seats);
    expect(g.state.seats[0]?.life).toBe(life + 2);
    const scry = g.state.pending;
    if (scry?.kind !== 'arrangeCards') throw new Error('a scry was expected');
    expect(scry.cards).toHaveLength(2);
    g.act(0).choose({ kind: 'arrangeCards', top: [...scry.cards], other: [] });
    g.expect.invariants();
  });

  /** Plays to chapter III, answering the scry of chapter II; the question of chapter III is pending. */
  function toChapterThree(g: Game) {
    nextChapter(g, seats);
    const scry = g.state.pending;
    if (scry?.kind !== 'arrangeCards') throw new Error('a scry was expected');
    g.act(0).choose({ kind: 'arrangeCards', top: [...scry.cards], other: [] });
    nextChapter(g, seats);
    const ask = g.state.pending;
    if (ask?.kind !== 'chooseCards') throw new Error('chapter III should ask for two cards');
    return ask;
  }
  const ownerOf = (g: Game, id: string) =>
    g.state.objects[id as keyof typeof g.state.objects]?.owner;

  test('chapter III: the controller chooses two of the cards, they enter under their owners control, and the rest go to the bottom of their owners libraries', () => {
    const g = exiledBears(seats);
    const ask = toChapterThree(g);
    expect(ask.legal).toHaveLength(seats);
    expect(ask.min).toBe(2);
    expect(ask.max).toBe(2);
    // The controller keeps for itself none of the choice: pick the cards of the last two seats.
    const keep = ask.legal.filter((id) => [seats - 1, seats - 2].includes(ownerOf(g, id) ?? -1));
    expect(keep).toHaveLength(2);
    const rest = ask.legal.filter((id) => !keep.includes(id));
    const libraries = g.state.seats.map((s) => s.library.length);
    g.act(0).choose({ kind: 'chooseCards', objects: keep });
    g.passAll();
    for (let seat = 0; seat < seats; seat += 1) {
      const bears = Object.values(g.state.objects).filter(
        (o) => o.owner === seat && nameOf(g, o) === BEARS,
      );
      expect(bears, `seat ${seat}`).toHaveLength(1);
      const [card] = bears;
      if (seat === seats - 1 || seat === seats - 2) {
        expect(card?.zone).toBe('battlefield');
        expect(card?.controller).toBe(seat);
        expect(g.state.seats[seat]?.library.length).toBe(libraries[seat]);
      } else {
        // The rest are on the bottom of their owner's library, not in exile and not on the battlefield.
        expect(card?.zone).toBe('library');
        expect(g.state.seats[seat]?.library.at(-1)).toBe(card?.id);
        expect(g.state.seats[seat]?.library.length).toBe((libraries[seat] ?? 0) + 1);
      }
    }
    expect(rest).toHaveLength(seats - 2);
    // The Saga is sacrificed after chapter III: nothing it exiled comes back or moves again.
    expect(zoneOf(g, VAULT.name, 0)).not.toBe('battlefield');
    expect(g.state.exile).toEqual([]);
    g.expect.invariants();
  });

  test('chapter III with fewer than two cards exiled returns the ones there are', () => {
    const g = cast(seats);
    g.act(0).chooseTargets('bears1');
    g.passAll();
    nextChapter(g, seats);
    const scry = g.state.pending;
    if (scry?.kind !== 'arrangeCards') throw new Error('a scry was expected');
    g.act(0).choose({ kind: 'arrangeCards', top: [...scry.cards], other: [] });
    nextChapter(g, seats);
    if (g.state.pending?.kind === 'chooseCards') {
      g.act(0).choose({ kind: 'chooseCards', objects: [...g.state.pending.legal] });
    }
    g.passAll();
    expect(zoneOf(g, BEARS, 1)).toBe('battlefield');
    expect(g.state.exile).toEqual([]);
    g.expect.invariants();
  });

  test('"until ~ leaves the battlefield": when the Saga leaves early, every card it exiled returns under its owners control', () => {
    const g = exiledBears(seats);
    for (let seat = 0; seat < seats; seat += 1) expect(zoneOf(g, BEARS, seat)).toBe('exile');
    g.act(0).cast(ZAP.name, { targets: [VAULT.name], pay: true });
    g.passAll();
    expect(zoneOf(g, VAULT.name, 0)).toBe('graveyard');
    for (let seat = 0; seat < seats; seat += 1) {
      expect(zoneOf(g, BEARS, seat), `seat ${seat}`).toBe('battlefield');
    }
    g.expect.invariants();
  });
});

describe('lowering', () => {
  const abilities = VAULT.faces[0]?.abilities ?? [];
  const chapters = JSON.stringify(abilities);

  test('chapter I is one slot of targets with different controllers, never the Saga, whose exile lasts until the Saga leaves and is linked to it', () => {
    expect(chapters).toContain('"differentControllers":true');
    expect(chapters).toContain('"other":true');
    expect(chapters).toContain('"until":"sourceLeaves"');
    expect(chapters).toContain('"linked":true');
    expect(chapters).not.toContain('"everyController"');
  });

  test('chapter III chooses the cards to return, then puts the cards left on the bottom of their owners libraries', () => {
    expect(chapters).toContain(
      JSON.stringify({
        kind: 'moveToZone',
        objects: { kind: 'choose', filter: { zone: 'exile', controller: 'you' }, count: 2 },
        to: 'battlefield',
        controller: 'owner',
      }),
    );
    expect(chapters).toContain(
      JSON.stringify({
        kind: 'moveToZone',
        objects: { kind: 'linkedExile' },
        to: 'library',
        position: 'bottom',
        ownersArrange: true,
      }),
    );
  });
});
