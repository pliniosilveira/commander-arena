// Valgavoth, Terror Eater (top 1,500, group 6), the real card of the golden corpus: ward by sacrificing three nonland permanents (CR 702.21a), the exile of the cards its controller
// did not control instead of an opponent's graveyard (CR 614.1a) and the cards of that exile played for life (CR 607.2a, 118.9). The other cards are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = GOLDEN.find((c) => c.name === 'Valgavoth, Terror Eater');
if (found === undefined) throw new Error('not in the golden corpus');
const valgavoth = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const NAME = valgavoth.definition.name;

const murder = parsed('SYNTHETIC Murder', 'Instant', 'Destroy target creature.', {
  manaCost: '{0}',
});
const gain = parsed('SYNTHETIC Gain', 'Instant', 'You gain 2 life.', { manaCost: '{3}' });
const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{2}',
  power: '2',
  toughness: '2',
});
const rock = parsed('SYNTHETIC Rock', 'Artifact', '', { manaCost: '{1}' });

function table(seats: 2 | 3 | 4 = 3) {
  const b = scenario({ seats });
  for (const def of [valgavoth.definition, murder, gain, bear, rock]) b.define(def);
  return b;
}

describe('Valgavoth, Terror Eater', () => {
  test('is supported and valid', () => {
    expect(valgavoth.support.unparsed).toEqual([]);
    expect(valgavoth.support.status).toBe('supported');
    expect(validateCard(valgavoth.definition)).toEqual([]);
  });

  test('ward: the opponent sacrifices three nonland permanents, or the spell is countered', () => {
    const b = table();
    b.seat(0).battlefield(NAME);
    b.seat(1).hand(murder.name).battlefield(rock.name, { count: 4 }).battlefield('Island');
    const g = b.at('precombatMain', { active: 1 }).build();
    g.act(1)
      .cast(murder.name, { targets: [NAME] })
      .pay();
    g.passAll();
    g.act(1).accept();
    g.act(1).choosePermanents(`${rock.name}[0]`, `${rock.name}[1]`, `${rock.name}[2]`);
    g.passAll();
    // The spell resolves; Valgavoth goes to its own controller's graveyard.
    g.expect.zone(NAME, 'graveyard');
    expect(g.state.battlefield.length).toBe(2);
    g.expect.invariants();
  });

  test('ward: with only two nonland permanents it cannot be paid', () => {
    const b = table();
    b.seat(0).battlefield(NAME);
    b.seat(1).hand(murder.name).battlefield(rock.name, { count: 2 }).battlefield('Island');
    const g = b.at('precombatMain', { active: 1 }).build();
    g.act(1)
      .cast(murder.name, { targets: [NAME] })
      .pay();
    g.passAll();
    g.expect.zone(NAME, 'battlefield');
    // Countered: the card its caster controlled is exiled instead of going to their graveyard.
    g.expect.zone(murder.name, 'exile');
  });

  test("an opponent's card is exiled and can be cast for life on your turn", () => {
    const b = table();
    b.seat(0).battlefield(NAME).hand(murder.name);
    b.seat(1).battlefield(bear.name);
    b.seat(2).hand(gain.name);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0)
      .cast(murder.name, { targets: [bear.name] })
      .pay();
    g.passAll();
    g.expect.zone(bear.name, 'exile');
    // Your own spell goes to your graveyard.
    g.expect.zone(murder.name, 'graveyard');
    // A spell cast this way costs life equal to its mana value and no mana (CR 118.9).
    expect(g.legalActions(0).filter((a) => a.kind === 'castSpell')).toEqual([
      expect.objectContaining({ alternative: 'lifeForMana' }),
    ]);
    g.act(0).cast(g.object({ name: bear.name, seat: 1 }).id, { alternative: 'lifeForMana' });
    g.passAll();
    g.expect.zone(bear.name, 'battlefield');
    g.expect.life(0, 38);
    g.expect.invariants();
  });

  test('a land of that exile is played as a land, for no life', () => {
    const rain = parsed('SYNTHETIC Rain', 'Sorcery', 'Destroy target land.', { manaCost: '{0}' });
    const b = table(4);
    b.define(rain);
    b.seat(0).battlefield(NAME).hand(rain.name);
    b.seat(3).battlefield('Mountain');
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0)
      .cast(rain.name, { targets: ['Mountain'] })
      .pay();
    g.passAll();
    g.expect.zone('Mountain', 'exile');
    g.act(0).playLand(g.object({ name: 'Mountain' }).id);
    g.expect.zone('Mountain', 'battlefield');
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test("an opponent's permanent you control goes to their graveyard", () => {
    const b = table();
    b.seat(0).battlefield(NAME).hand(murder.name);
    b.seat(1).battlefield(bear.name, { controller: 0 });
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0)
      .cast(murder.name, { targets: [bear.name] })
      .pay();
    g.passAll();
    g.expect.zone(bear.name, 'graveyard');
  });

  test('the cards are not playable on another turn', () => {
    const b = table();
    b.seat(0).battlefield(NAME);
    b.seat(1).hand(murder.name).battlefield(bear.name);
    const g = b.at('precombatMain', { active: 1 }).build();
    g.act(1)
      .cast(murder.name, { targets: [bear.name] })
      .pay();
    g.passAll();
    g.expect.zone(bear.name, 'exile');
    // The opponent's own spell too: they controlled it, not the controller of Valgavoth.
    g.expect.zone(murder.name, 'exile');
    expect(g.legalActions(0).some((a) => a.kind === 'castSpell')).toBe(false);
  });
});
