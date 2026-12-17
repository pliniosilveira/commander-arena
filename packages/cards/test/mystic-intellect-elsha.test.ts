// Elsha of the Infinite (issue 204, Mystic Intellect deck): "You may cast noncreature spells from the top of your library. If you cast a spell this way, you may
// cast it as though it had flash." The real card from the golden corpus, played through the scenario DSL: `castFromTopOfLibrary` of the spells that are not creatures,
// with `asThoughFlash` (CR 601.3, 601.3b, 702.8a, 401.5). The other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const ELSHA = real('Elsha of the Infinite');
const SORCERY = parsed('SYNTHETIC Library Sorcery', 'Sorcery', 'You gain 3 life.', {
  manaCost: '{1}',
});
const SECOND = parsed('SYNTHETIC Second Library Sorcery', 'Sorcery', 'You gain 3 life.', {
  manaCost: '{1}',
});
const BEAR = parsed('SYNTHETIC Library Bear', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
// The permission without its second sentence: the spells keep the timing of their type.
const PLAIN = parsed(
  'SYNTHETIC Plain Library Caster',
  'Creature — Djinn',
  'You may cast noncreature spells from the top of your library.',
  { manaCost: '{3}', power: '1', toughness: '1' },
);
const FILLER = Array.from({ length: 10 }, () => 'Island');

const game = (
  top: readonly string[],
  options: { permission?: string; lands?: number; seats?: number; active?: number } = {},
) => {
  const seats = options.seats ?? 2;
  let b = scenario({ seats })
    .define(ELSHA)
    .define(SORCERY)
    .define(SECOND)
    .define(BEAR)
    .define(PLAIN)
    .seat(0)
    .battlefield(
      ...(options.permission === undefined ? [ELSHA.name] : [options.permission]),
      ...Array.from({ length: options.lands ?? 3 }, () => 'Island'),
    )
    .library(...top, ...FILLER);
  for (let seat = 1; seat < seats; seat += 1) b = b.seat(seat).library(...FILLER);
  const active = options.active ?? 0;
  return b.at('precombatMain', { active, turn: active + 1 }).build();
};

describe('Elsha of the Infinite: noncreature spells from the top of the library', () => {
  test('the card is read whole', () => {
    expect(ELSHA.faces[0]?.abilities.at(-1)).toEqual({
      kind: 'static',
      static: {
        kind: 'castFromTopOfLibrary',
        spells: { notTypes: ['creature'] },
        asThoughFlash: true,
      },
    });
  });

  test('an instant and a sorcery on top may be cast; it goes to the stack and resolves', () => {
    const g = game([SORCERY.name]);
    g.expect.legal(0, { cast: { name: SORCERY.name, zone: 'library', seat: 0 } });
    g.act(0).cast(SORCERY.name, { pay: true });
    // Prowess triggers on the noncreature spell, as on any other cast.
    g.expect.stack([`${ELSHA.name} (ability)`, SORCERY.name]);
    g.passAll();
    g.expect.life(0, 43);
    g.expect.pt(ELSHA.name, 4, 4);
    g.expect.zone(SORCERY.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature and a land on top are not offered', () => {
    for (const top of [BEAR.name, 'Forest']) {
      const g = game([top]);
      g.expect.illegal(0, { cast: { name: top, zone: 'library', seat: 0 } });
    }
  });

  test('only the top card: the second card of the library cannot be cast', () => {
    const g = game([BEAR.name, SORCERY.name]);
    g.expect.illegal(0, { cast: { name: SORCERY.name, zone: 'library', seat: 0 } });
  });

  test('cast this way, a sorcery may be cast at the timing of an instant: in an opponent turn and with a spell on the stack (CR 601.3b)', () => {
    const g = game([SORCERY.name, SECOND.name], { lands: 4, seats: 3, active: 2 });
    g.act(2).pass();
    g.expect.legal(0, { cast: { name: SORCERY.name, zone: 'library', seat: 0 } });
    g.act(0).cast(SORCERY.name, { pay: true });
    // The next card is now on top, and it may be cast while the first is still on the stack.
    g.expect.legal(0, { cast: { name: SECOND.name, zone: 'library', seat: 0 } });
    g.act(0).cast(SECOND.name, { pay: true });
    g.passAll();
    g.expect.life(0, 46);
    g.expect.invariants();
  });

  test('the permission alone gives no flash: a sorcery on top is cast only at sorcery timing', () => {
    const g = game([SORCERY.name], { permission: PLAIN.name, active: 1 });
    g.act(1).pass();
    g.expect.illegal(0, { cast: { name: SORCERY.name, zone: 'library', seat: 0 } });
    const own = game([SORCERY.name], { permission: PLAIN.name });
    own.expect.legal(0, { cast: { name: SORCERY.name, zone: 'library', seat: 0 } });
  });

  test('the same sorcery in the hand keeps its timing: only a spell cast this way has the flash permission', () => {
    const g = scenario()
      .define(ELSHA)
      .define(SORCERY)
      .seat(0)
      .battlefield(ELSHA.name, 'Island', 'Island')
      .hand(SORCERY.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).pass();
    g.expect.illegal(0, { cast: { name: SORCERY.name, zone: 'hand', seat: 0 } });
  });

  test('the costs are paid (ruling 2019-08-23): without the mana the top card cannot be cast', () => {
    const g = game([SORCERY.name], { lands: 0 });
    g.expect.illegal(0, { cast: { name: SORCERY.name, zone: 'library', seat: 0 } });
  });

  test('an opponent cannot cast my top card, and the permission is not theirs', () => {
    const g = game([SORCERY.name], { seats: 3, active: 1 });
    g.expect.illegal(1, { cast: { name: SORCERY.name, zone: 'library', seat: 0 } });
  });
});
