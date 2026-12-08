// Ludevic, Necrogenius // Olag, Ludevic's Hubris (issue 143), read from the real Oracle text of the golden corpus through the grammar only (no override).
// Front: "Whenever Ludevic enters or attacks, mill a card." and "{X}{U}{U}{B}{B}, Exile X creature cards from your graveyard: Transform Ludevic. X can't be 0. Activate only as a sorcery."
// Back: "As this creature transforms into Olag, Ludevic's Hubris, it becomes a copy of a creature card exiled with it, except its name is Olag, Ludevic's Hubris, it's 4/4, and it's a
// legendary blue and black Zombie in addition to its other colors and types. Put a number of +1/+1 counters on Olag equal to the number of creature cards exiled with it."
// Pins (CR numbers unchecked, the CR text was not at hand): CR 701.27 (transform), 712.18 (the same object), 707.2 and 707.9 (copy and its exceptions), 613.2a (layer 1), 607.2a
// (the cards exiled with it), 112 abilities of the copy are the ones of the card copied.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const LUDEVIC = real("Ludevic, Necrogenius // Olag, Ludevic's Hubris");

const game = (graveyard: readonly string[], seats: 2 | 3 = 2) => {
  const b = scenario({ seats })
    .define(LUDEVIC)
    .seat(0)
    .battlefield(LUDEVIC.name, { label: 'ludevic' })
    .battlefield('Island', 'Island', 'Island', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
    .graveyard(...graveyard)
    .library('Island', 'Island', 'Island')
    .seat(1)
    .library('Island', 'Island', 'Island');
  if (seats === 3) b.seat(2).library('Island', 'Island', 'Island');
  return b.at('precombatMain', { active: 0 }).build();
};

const nameOf = (g: ReturnType<typeof game>) =>
  g.view(0).battlefield.find((o) => o.id === g.id('ludevic'))?.name;

describe('Ludevic, Necrogenius // Olag, Ludevic’s Hubris', () => {
  test('the card is read completely, with the exile cost linked to the back face', () => {
    expect(LUDEVIC.layout).toBe('transform');
    const exile =
      LUDEVIC.faces[0]?.abilities.flatMap((a) =>
        a.kind === 'activated' ? a.cost.filter((c) => c.kind === 'exileFromGraveyard') : [],
      ) ?? [];
    expect(exile).toEqual([expect.objectContaining({ countX: true, linked: true })]);
    expect(LUDEVIC.faces[1]?.abilities).toContainEqual({
      kind: 'replacement',
      replacement: {
        kind: 'asTransforms',
        cardTypes: ['creature'],
        copy: {
          addSupertypes: ['legendary'],
          addSubtypes: ['Zombie'],
          addColors: ['U', 'B'],
          setPt: { power: 4, toughness: 4 },
        },
        counters: { counter: '+1/+1', perLinkedExile: ['creature'] },
      },
    });
  });

  test('transforming with one creature card exiled makes Olag a copy of it with a counter', () => {
    const g = game(['Serra Angel']);
    g.act(0).activate('ludevic', { x: 1, pay: true });
    g.passAll();
    expect(nameOf(g)).toBe("Olag, Ludevic's Hubris");
    g.expect.derived('ludevic', { types: ['creature'], supertypes: ['legendary'] });
    // 4/4 by the exception, one counter for the one creature card exiled with it, and the Angel's flying and vigilance.
    g.expect.pt('ludevic', 5, 5);
    g.expect.counters('ludevic', { '+1/+1': 1 });
    const view = g.view(0).battlefield.find((o) => o.id === g.id('ludevic'));
    expect([...(view?.subtypes ?? [])].sort()).toEqual(['Angel', 'Zombie']);
    expect([...(view?.colors ?? [])].sort()).toEqual(['B', 'U', 'W']);
    expect(view?.keywords).toEqual(expect.arrayContaining(['flying', 'vigilance']));
    g.expect.invariants();
  });

  test('with two cards exiled its controller chooses which to copy and both count', () => {
    const g = game(['Serra Angel', 'Grizzly Bears']);
    g.act(0).activate('ludevic', { x: 2, pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards({ name: 'Grizzly Bears', zone: 'exile' });
    const view = g.view(0).battlefield.find((o) => o.id === g.id('ludevic'));
    expect([...(view?.subtypes ?? [])].sort()).toEqual(['Bear', 'Zombie']);
    expect(view?.keywords ?? []).not.toContain('flying');
    g.expect.pt('ludevic', 6, 6);
    g.expect.counters('ludevic', { '+1/+1': 2 });
  });

  test('in a game of three seats it works the same', () => {
    const g = game(['Grizzly Bears'], 3);
    g.act(0).activate('ludevic', { x: 1, pay: true });
    g.passAll();
    expect(nameOf(g)).toBe("Olag, Ludevic's Hubris");
    g.expect.pt('ludevic', 5, 5);
    g.expect.invariants();
  });

  test('X can not be 0', () => {
    const g = game(['Grizzly Bears']);
    expect(() => g.act(0).activate('ludevic', { x: 0, pay: true })).toThrow();
    g.passAll();
    expect(nameOf(g)).toBe('Ludevic, Necrogenius');
    g.expect.counters('ludevic', {});
  });
});
