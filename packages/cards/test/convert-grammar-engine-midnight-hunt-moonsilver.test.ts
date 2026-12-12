// Midnight Hunt Commander deck, group G7 (Moonsilver Key): "an artifact card with a mana ability or a basic land card" as a library search (CR 605.1a, 701.23). The line is the real wording
// of the card; the cards defined here are SYNTHETIC copies (a SYNTHETIC name, the words the grammar reads). The engine runs what is lowered, through applyAction.
// Rules cited are those the repository's own code already cites; they are not looked up here: the CR text is not in this checkout.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const KEY_TEXT =
  '{1}, {T}, Sacrifice ~: Search your library for an artifact card with a mana ability or a basic land card, reveal it, put it into your hand, then shuffle.';
const key = parsed('SYNTHETIC Parsed Key', 'Artifact', KEY_TEXT, { manaCost: '{2}' });
const rock = parsed('SYNTHETIC Parsed Mana Rock', 'Artifact', '{T}: Add {C}.', { manaCost: '{1}' });
const relic = parsed('SYNTHETIC Parsed Plain Relic', 'Artifact', '', { manaCost: '{2}' });
const bear = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const FILLER = ['Island', 'Island', 'Island', 'Island'] as const;

describe('Moonsilver Key: search for an artifact card with a mana ability or a basic land card', () => {
  test('reads as a search whose filter is the choice of the two kinds, revealed, to the hand, shuffled', () => {
    const [ability] = readAll(KEY_TEXT.replace('~', 'This artifact'), 'artifact').abilities ?? [];
    expect(ability).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'search',
        filter: {
          anyOf: [
            { types: ['artifact'], hasManaAbility: true },
            { types: ['land'], supertypes: ['basic'] },
          ],
        },
        reveal: true,
        shuffle: true,
        destinations: [{ zone: 'hand' }],
      },
    });
  });

  test('"a mana ability" is read only after a card type, one card', () => {
    for (const bad of [
      'Search your library for a card with a mana ability, put it into your hand, then shuffle.',
      'Search your library for up to two artifact cards with a mana ability, put them into your hand, then shuffle.',
    ]) {
      expect(dropped(`{T}: ${bad}`, 'artifact'), bad).toBeDefined();
    }
  });

  function board() {
    return scenario({ seats: 3 })
      .define(key)
      .define(rock)
      .define(relic)
      .define(bear)
      .seat(0)
      .battlefield(key.name, 'Island', 'Island')
      .library(relic.name, bear.name, rock.name, 'Forest', ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('it finds the mana artifact or the basic land, not the plain artifact or the creature', () => {
    const g = board();
    g.act(0).activate(key.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a search choice');
    expect(d.legal).toContain(g.id(rock.name));
    expect(d.legal).not.toContain(g.id(relic.name));
    expect(d.legal).not.toContain(g.id(bear.name));
    // The mana artifact and the Forest, nothing else (the filler is Islands, which are basic lands too: four more).
    expect(d.legal).toHaveLength(2 + FILLER.length);
    g.act(0).chooseCards(rock.name);
    g.expect.zone(rock.name, 'hand', { seat: 0 });
    g.expect.zone(key.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});
