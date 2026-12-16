// Arcane Maelstrom (issue 197), group 2: "Whenever you copy an instant spell". The REAL Oracle text of Kalamax, the Stormsire (the corpus's golden.jsonl) goes through the grammar as a
// card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins: CR 707.10
// (a copy of a spell is put onto the stack, not cast), CR 603.2 (a trigger for each copy). Three seats: only the copies of the controller of the ability count.
// Cards named SYNTHETIC are not real.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const KALAMAX = real('Kalamax, the Stormsire');
const CHAT = real('A Little Chat'); // Instant, Casualty 1
const STAFF = real('Twinning Staff'); // one more copy each time a spell is copied
// SYNTHETIC: a sorcery with Casualty, to copy a spell that is not an instant.
const MUSING = parsed('SYNTHETIC Musing', 'Sorcery', 'Casualty 1\nDraw a card.', {
  manaCost: '{1}{U}',
});
const BEARS = 'Grizzly Bears'; // 2/2
const ISLANDS = Array.from({ length: 10 }, () => 'Island');

describe('Kalamax, the Stormsire (CR 707.10, 603.2): the second ability', () => {
  test('the card is valid and both abilities are read', () => {
    expect(validateCard(KALAMAX)).toEqual([]);
    expect(KALAMAX.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', by: 'you', filter: { types: ['instant'] } },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'castSpell', by: 'you', copiedOnly: true, filter: { types: ['instant'] } },
        effect: { kind: 'addCounters', counter: '+1/+1' },
      },
    ]);
  });

  test('"an instant or sorcery spell" is a choice of the two kinds, and a plain "a spell" is every spell', () => {
    const both = parsed(
      'SYNTHETIC Both',
      'Creature — Wizard',
      'Whenever you copy an instant or sorcery spell, put a +1/+1 counter on ~.',
      { power: '1', toughness: '1' },
    );
    expect(both.faces[0]?.abilities[0]).toMatchObject({
      trigger: {
        kind: 'castSpell',
        by: 'you',
        copiedOnly: true,
        filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
      },
    });
    const any = parsed(
      'SYNTHETIC Any',
      'Creature — Wizard',
      'Whenever you copy a spell, put a +1/+1 counter on ~.',
      { power: '1', toughness: '1' },
    );
    expect(any.faces[0]?.abilities[0]).toMatchObject({
      trigger: { kind: 'castSpell', by: 'you', copiedOnly: true, filter: { stackKind: 'spell' } },
    });
  });

  const board = (opts: {
    tapped?: boolean;
    staff?: boolean;
    sorcery?: boolean;
    caster?: 0 | 1;
  }) => {
    const spell = opts.sorcery === true ? MUSING : CHAT;
    const caster = opts.caster ?? 0;
    const b = scenario({ seats: 3 }).define(KALAMAX).define(CHAT).define(MUSING).define(STAFF);
    b.seat(0)
      .life(20)
      .library(...ISLANDS);
    b.battlefield(KALAMAX.name, { tapped: opts.tapped === true });
    b.seat(1)
      .life(20)
      .library(...ISLANDS);
    b.seat(2)
      .life(20)
      .library(...ISLANDS);
    // The caster: seat 0 (the controller of Kalamax) or seat 1 (an opponent of it).
    b.seat(caster).hand(spell.name).battlefield('Island', 'Island', 'Island', BEARS);
    if (opts.staff === true) b.battlefield(STAFF.name);
    return b.at('precombatMain', { active: caster }).build();
  };
  const power = (g: ScenarioGame) => {
    const k = Object.values(g.state.objects).find(
      (o) => o.zone === 'battlefield' && o.counters['+1/+1'] !== undefined,
    );
    return k?.counters['+1/+1'] ?? 0;
  };

  test('the first ability copies the instant and the copy puts a counter on it', () => {
    const g = board({ tapped: true });
    g.act(0).cast(CHAT.name, { pay: true });
    g.act(0).choosePermanents();
    g.passAll();
    expect(power(g)).toBe(1);
    g.expect.invariants();
  });

  test('a copy made by casualty is a copy of an instant spell too', () => {
    const g = board({});
    g.act(0).cast(CHAT.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    expect(power(g)).toBe(1);
  });

  test('one trigger for each copy: Twinning Staff makes two copies of the one spell', () => {
    const g = board({ staff: true });
    g.act(0).cast(CHAT.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    expect(power(g)).toBe(2);
  });

  test('a copy of a sorcery spell does not trigger it', () => {
    const g = board({ sorcery: true });
    g.act(0).cast(MUSING.name, { pay: true });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    expect(power(g)).toBe(0);
  });

  test('a copy an opponent makes of its own instant does not trigger it', () => {
    const g = board({ caster: 1 });
    g.act(1).cast(CHAT.name, { pay: true });
    g.act(1).choosePermanents(BEARS);
    g.passAll();
    expect(power(g)).toBe(0);
  });
});
