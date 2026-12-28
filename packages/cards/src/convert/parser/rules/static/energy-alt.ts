/**
 * The Aetherdrift energy deck (issue 105): "You may pay eight {E} rather than pay the mana cost for permanent spells you cast." (Nissa, Worldsoul Speaker; CR 118.9: an alternative cost, chosen
 * as the spell is cast, CR 107.14: energy is paid by removing counters, CR 613.1f: a static ability of a permanent gives it to spells). The engine's `grantEnergyAlternative`.
 */
import { fail, pattern } from '../../combinators';
import type { IrStatic } from '../../ir/types';
import { CREATURE_TYPES } from '../noun/creature-types';
import { defineRule } from '../registry';
import { staticOf, subjectNoun } from './angels-words';

export const STATIC_PAY_ZERO_ALT_COST_FROM_EXILE = defineRule<IrStatic>({
  id: 'static.pay-zero-alt-cost-creatures-from-exile',
  family: 'static',
  leading: ['once'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 601.2a (Casting Spells)',
    'CR 601.2b (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Once each turn, you may pay {0} rather than pay the mana cost for a creature spell you cast from exile.',
    // Warped Space: any kind of spell, permanent or not.
    'Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast from exile.',
  ],
  rejects: [
    'Once each turn, you may pay {0} rather than pay the mana cost for a creature spell you cast from exile',
    'Once each turn, you may pay {1} rather than pay the mana cost for a creature spell you cast from exile.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a creature spell you cast from your graveyard.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a creature spell you cast.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a noncreature spell you cast from exile.',
    'Once each turn, you may pay {0} rather than pay the mana cost for creature spells you cast from exile.',
    'You may pay {0} rather than pay the mana cost for a creature spell you cast from exile.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a creature spell an opponent casts from exile.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /once each turn, you may pay \{0\} rather than pay the mana cost for a (creature )?spell you cast from exile\.(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.pay-zero-alt-cost-creatures-from-exile';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', { start: pos, end: r.pos }, id),
        [
          {
            kind: 'energyAlternative',
            count: 0,
            fromExile: true,
            oncePerTurn: true,
            ...(r.value[1] === undefined ? { anySpell: true as const } : { types: ['creature'] }),
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.pay-zero-alt-cost-mana-value-counters`: "Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast with mana value X or less, where X is the number of
 * time counters on ~." (As Foretold; CR 118.9, 601.2b, 202.3, 122.1, 613.1f): a spell of any kind, cast from anywhere, once each turn for each permanent with the ability, whose mana value
 * is at most the counters of that kind on the permanent. Not read: another cost, "spells" (no once each turn), a spell of a kind, a zone, another player's spells, no "~".
 */
export const STATIC_PAY_ZERO_ALT_COST_MANA_VALUE_COUNTERS = defineRule<IrStatic>({
  id: 'static.pay-zero-alt-cost-mana-value-counters',
  family: 'static',
  leading: ['once'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 202.3 (Mana Value)',
    'CR 122.1 (Counters)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast with mana value X or less, where X is the number of time counters on ~.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast with mana value X or less, where X is the number of charge counters on ~.',
  ],
  rejects: [
    'Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast with mana value X or less, where X is the number of time counters on ~',
    'Once each turn, you may pay {1} rather than pay the mana cost for a spell you cast with mana value X or less, where X is the number of time counters on ~.',
    'You may pay {0} rather than pay the mana cost for a spell you cast with mana value X or less, where X is the number of time counters on ~.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a creature spell you cast with mana value X or less, where X is the number of time counters on ~.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast from exile with mana value X or less, where X is the number of time counters on ~.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a spell an opponent casts with mana value X or less, where X is the number of time counters on ~.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a spell you cast with mana value X or less, where X is the number of time counters on target permanent.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /once each turn, you may pay \{0\} rather than pay the mana cost for a spell you cast with mana value x or less, where x is the number of ([a-z]+) counters on ~\.(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const counter = (r.value[1] ?? '').toLowerCase();
    if (counter === '') return fail(ctx, pos);
    const id = 'static.pay-zero-alt-cost-mana-value-counters';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', { start: pos, end: r.pos }, id),
        [
          {
            kind: 'energyAlternative',
            count: 0,
            oncePerTurn: true,
            manaValueAtMostCounters: counter,
          },
        ],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const STATIC_PAY_ZERO_ALT_COST_COLORLESS_FROM_HAND = defineRule<IrStatic>({
  id: 'static.pay-zero-alt-cost-colorless-from-hand',
  family: 'static',
  leading: ['once'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 601.2a (Casting Spells)',
    'CR 601.2b (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'Once each turn, you may pay {0} rather than pay the mana cost for a colorless spell you cast from your hand.',
  ],
  rejects: [
    'Once each turn, you may pay {0} rather than pay the mana cost for a colorless spell you cast from your hand',
    'Once each turn, you may pay {1} rather than pay the mana cost for a colorless spell you cast from your hand.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a colorless spell you cast from exile.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a colorless spell you cast.',
    'Once each turn, you may pay {0} rather than pay the mana cost for colorless spells you cast from your hand.',
    'You may pay {0} rather than pay the mana cost for a colorless spell you cast from your hand.',
    'Once each turn, you may pay {0} rather than pay the mana cost for a colorless spell an opponent casts from their hand.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /once each turn, you may pay \{0\} rather than pay the mana cost for a colorless spell you cast from your hand\.(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.pay-zero-alt-cost-colorless-from-hand';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', { start: pos, end: r.pos }, id),
        [{ kind: 'energyAlternative', count: 0, oncePerTurn: true, colorless: true }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const STATIC_PAY_ENERGY_ALT_COST = defineRule<IrStatic>({
  id: 'static.pay-energy-alt-cost-permanents',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 107.14 (Energy)',
    'CR 601.2b (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'You may pay eight {E} rather than pay the mana cost for permanent spells you cast.',
    'You may pay {E}{E} rather than pay the mana cost for permanent spells you cast.',
  ],
  rejects: [
    'You may pay eight {E} rather than pay the mana cost for permanent spells you cast',
    'You may pay eight {E} rather than pay the mana cost for creature spells you cast.',
    'You may pay eight {E} rather than pay the mana cost for permanent spells your opponents cast.',
    'You may pay eight {E} rather than pay the mana cost for permanent spells you cast from your hand.',
    'You may pay 8 life rather than pay the mana cost for permanent spells you cast.',
    'You may pay {1}{E} rather than pay the mana cost for permanent spells you cast.',
    'If you control a Swamp, you may pay eight {E} rather than pay the mana cost for permanent spells you cast.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may pay (?:(one|two|three|four|five|six|seven|eight|nine|ten) \{E\}|((?:\{E\}){1,10})) rather than pay the mana cost for permanent spells you cast\.(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
    const count =
      r.value[1] !== undefined
        ? words.indexOf(r.value[1].toLowerCase()) + 1
        : (r.value[2] ?? '').length / 3;
    return {
      ok: true,
      value: staticOf(
        'static.pay-energy-alt-cost-permanents',
        subjectNoun(
          'you',
          'you',
          { start: pos, end: r.pos },
          'static.pay-energy-alt-cost-permanents',
        ),
        [{ kind: 'energyAlternative', count }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

export const STATIC_PAY_ZERO_ALT_COST_TYPED_CREATURES = defineRule<IrStatic>({
  id: 'static.pay-zero-alt-cost-typed-creature-spells',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: [
    'You may pay {0} rather than pay the mana cost for Zombie creature spells you cast.',
    'You may pay {0} rather than pay the mana cost for Goblin creature spells you cast.',
  ],
  rejects: [
    'You may pay {0} rather than pay the mana cost for Zombie creature spells you cast',
    'You may pay {1} rather than pay the mana cost for Zombie creature spells you cast.',
    'You may pay {0} rather than pay the mana cost for Zombie creature spells your opponents cast.',
    'You may pay {0} rather than pay the mana cost for Zombie creature spells you cast from your hand.',
    'You may pay {0} rather than pay the mana cost for Banana creature spells you cast.',
    'Once each turn, you may pay {0} rather than pay the mana cost for Zombie creature spells you cast.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may pay \{0\} rather than pay the mana cost for ([a-z]+) creature spells you cast\.(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const word = r.value[1];
    const type =
      word === undefined ? undefined : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    if (type === undefined || !CREATURE_TYPES.has(type)) return fail(ctx, pos);
    const id = 'static.pay-zero-alt-cost-typed-creature-spells';
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', { start: pos, end: r.pos }, id),
        [{ kind: 'energyAlternative', count: 0, types: ['creature'], subtypes: [type] }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});

/**
 * `static.grant-mana-alt-cost`: "You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast." (Fist of Suns; CR 118.9: an alternative cost, chosen as the spell is
 * cast, CR 118.9a, 613.1f: a static ability of a permanent gives it to the spells). Plain mana symbols only. Not read: another player's spells, a kind of spell ("for creature spells"),
 * a zone, "once each turn", {X}, hybrid or Phyrexian mana, {0}.
 */
export const STATIC_GRANT_MANA_ALT_COST = defineRule<IrStatic>({
  id: 'static.grant-mana-alt-cost',
  family: 'static',
  leading: ['you'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 601.2b (Casting Spells)',
    'CR 613.1f (Interaction of Continuous Effects)',
  ],
  examples: ['You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast.'],
  rejects: [
    'You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast',
    'You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for creature spells you cast.',
    'You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells your opponents cast.',
    'You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast from exile.',
    'You may pay {X} rather than pay the mana cost for spells you cast.',
    'You may pay {W/U} rather than pay the mana cost for spells you cast.',
    'You may pay {0} rather than pay the mana cost for spells you cast.',
    'Once each turn, you may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast.',
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /you may pay ((?:\{(?:[1-9]\d*|[WUBRGC])\})+) rather than pay the mana cost for spells you cast\.(?![\p{L}\p{N}])/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const id = 'static.grant-mana-alt-cost';
    const symbols = [...(r.value[1] ?? '').matchAll(/\{([^}]+)\}/gu)].map((m) => m[1] ?? '');
    return {
      ok: true,
      value: staticOf(
        id,
        subjectNoun('you', 'you', { start: pos, end: r.pos }, id),
        [{ kind: 'manaAlternativeGrant', symbols }],
        pos,
        r.pos,
      ),
      pos: r.pos,
    };
  },
});
