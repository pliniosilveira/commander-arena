// Deck support issue 1137 (Judith, Carnage Connoisseur): the REAL cards of the golden corpus, read through the grammar only and played through applyAction. Stand-ins are
// SYNTHETIC (named so).
import { readFileSync } from 'node:fs';
import type { CardDefinition, GameState } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const WALL = parsed('SYNTHETIC Parsed Wall', 'Creature — Wall', '', {
  manaCost: '{1}{W}',
  power: '0',
  toughness: '5',
});

function tokens(state: GameState): number {
  return state.battlefield.filter((id) => (state.objects[id]?.token ?? null) !== null).length;
}

describe('Tor Wauki the Younger: "If another source you control would deal noncombat damage to a permanent or player, it deals that much damage plus 1 to that permanent or player instead." (CR 614.1a, 120.2b, 120.3)', () => {
  const TOR = real('Tor Wauki the Younger');
  const game = (seats: 2 | 3) => {
    let b = scenario({ seats })
      .define(TOR)
      .define(WALL)
      .seat(0)
      .battlefield(TOR.name, WALL.name)
      .battlefield('Mountain')
      .hand(BOLT);
    for (let s = 1; s < seats; s++) b = b.seat(s).battlefield(BEARS);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('reads as a damage bonus of the other sources, to any recipient, noncombat only', () => {
    expect(TOR.faces[0]?.abilities.find((a) => a.kind === 'replacement')).toMatchObject({
      replacement: {
        kind: 'damageBonus',
        sources: { other: true, controller: 'you' },
        amount: 1,
        noncombatOnly: true,
        anyRecipient: true,
      },
    });
  });

  test('a Bolt deals 4 to an opponent at any seat, and its own trigger deals 2 (Tor Wauki is not "another" source)', () => {
    for (const target of [1, 2] as const) {
      const other = target === 1 ? 2 : 1;
      const g = game(3);
      g.act(0).cast(BOLT, { targets: [{ player: target }], pay: true });
      g.act(0).chooseTargets({ player: other });
      g.passAll();
      g.passAll();
      g.expect.life(target, 36);
      g.expect.life(other, 38);
    }
  });

  test('the controller and their own permanents get the extra damage too', () => {
    const g = game(2);
    g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.act(0).chooseTargets(WALL.name);
    g.passAll();
    g.passAll();
    // 4 from the Bolt, and 2 back from the trigger's damage to the Wall: Tor Wauki has lifelink (CR 702.15b).
    g.expect.life(0, 38);
    g.expect.damage(WALL.name, 2);
  });

  test('combat damage is not increased', () => {
    const g = scenario()
      .define(TOR)
      .seat(0)
      .battlefield(TOR.name, BEARS)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([BEARS]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
  });
});

describe('Pestilent Spirit: "Instant and sorcery spells you control have deathtouch." (CR 702.2b, 702.2c, 704.5h, 613.1f)', () => {
  const SPIRIT = real('Pestilent Spirit');
  const game = (caster: 0 | 1) =>
    scenario()
      .define(SPIRIT)
      .define(WALL)
      .seat(0)
      .battlefield(SPIRIT.name, 'Mountain')
      .hand(...(caster === 0 ? [BOLT] : []))
      .seat(1)
      .battlefield(WALL.name, 'Mountain')
      .hand(...(caster === 1 ? [BOLT] : []))
      .at('precombatMain', { active: caster })
      .build();

  test('reads as deathtouch given to the instant and sorcery spells its controller controls', () => {
    expect(SPIRIT.faces[0]?.abilities.find((a) => a.kind === 'static')).toMatchObject({
      static: {
        kind: 'grantKeywordToSpells',
        keyword: { kind: 'deathtouch' },
        controlled: true,
      },
    });
  });

  test('my Bolt destroys a 0/5 creature: any damage from a deathtouch source is lethal', () => {
    const g = game(0);
    g.act(0).cast(BOLT, { targets: [WALL.name], pay: true });
    g.passAll();
    g.expect.zone(WALL.name, 'graveyard');
  });

  test("an opponent's Bolt has no deathtouch", () => {
    const g = scenario()
      .define(SPIRIT)
      .define(WALL)
      .seat(0)
      .battlefield(SPIRIT.name, WALL.name)
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [WALL.name], pay: true });
    g.passAll();
    g.expect.zone(WALL.name, 'battlefield');
    g.expect.damage(WALL.name, 3);
  });
});

describe('Raphael, Fiendish Savior (CR 205.3m, 611.3a, 603.4, 404.1)', () => {
  const RAPHAEL = real('Raphael, Fiendish Savior');
  const kinds = ['Demon', 'Devil', 'Imp', 'Tiefling'].map((t) =>
    parsed(`SYNTHETIC Parsed ${t}`, `Creature — ${t}`, '', {
      manaCost: '{1}{B}',
      power: '1',
      toughness: '1',
    }),
  );

  test("other Demons, Devils, Imps and Tieflings I control get +1/+1 and lifelink; Raphael, a Bear and an opponent's Devil do not", () => {
    let b = scenario().define(RAPHAEL);
    for (const k of kinds) b = b.define(k);
    const g0 = b.seat(0).battlefield(RAPHAEL.name, BEARS);
    let c = g0;
    for (const k of kinds) c = c.battlefield(k.name, { label: k.name.split(' ').pop() ?? '' });
    const g = c
      .seat(1)
      .battlefield(kinds[1]?.name ?? '', { label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
    for (const k of kinds) {
      const label = k.name.split(' ').pop() ?? '';
      g.expect.pt(label, 2, 2);
      g.expect.derived(label, { keywords: ['lifelink'] });
    }
    g.expect.derived(RAPHAEL.name, { keywords: ['flying'] });
    g.expect.derived('theirs', { keywords: [] });
    g.expect.pt(RAPHAEL.name, 4, 4);
    g.expect.pt(BEARS, 2, 2);
    g.expect.pt('theirs', 1, 1);
  });

  const run = (owner: 0 | 1 | null, active: 0 | 1) => {
    let b = scenario().define(RAPHAEL).seat(0).battlefield(RAPHAEL.name, 'Mountain').hand(BOLT);
    if (owner === 0) b = b.battlefield(BEARS);
    b = b.seat(1);
    if (owner === 1) b = b.battlefield(BEARS);
    const g = b.at('precombatMain', { active }).build();
    if (owner !== null) {
      if (active === 1) {
        g.act(1).pass();
      }
      g.act(0).cast(BOLT, { targets: [BEARS], pay: true });
      g.passAll();
      g.expect.zone(BEARS, 'graveyard');
    }
    const before = tokens(g.state);
    g.advanceTo('end');
    g.passAll();
    return tokens(g.state) - before;
  };

  test('a creature card put into my graveyard this turn makes a Devil at the end step', () => {
    expect(run(0, 0)).toBe(1);
  });

  test("it checks each end step, an opponent's too", () => {
    expect(run(0, 1)).toBe(1);
  });

  test('no creature card in my graveyard this turn, no Devil', () => {
    expect(run(null, 0)).toBe(0);
  });

  test("an opponent's creature card going to their graveyard does not count", () => {
    expect(run(1, 0)).toBe(0);
  });
});
