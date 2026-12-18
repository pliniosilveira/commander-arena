/**
 * Lowering of "untap all Forests put onto the battlefield this way. They become 3/3 green creatures with haste that are still lands." (Hunting Wilds; CR 701.26a, 608.2c, 613.1d, 613.1e,
 * 613.4b, 611.2a, 205.1b): the lands the search before it put onto the battlefield (the engine's `moved`) untap and, for as long as they stay on the battlefield, are creatures in addition to their
 * land type and other types, of the color and the base power and toughness, with the keywords.
 */
import type { Color, Effect } from '@commander-arena/engine';
import type { IrClause } from '../ir/types';
import { grantedKeyword } from '../rules/keyword/vocabulary';
import { arg, type Effects, failure } from './clauses';
import { missingFeatures } from './features';
import { colorLetter } from './nouns';
import type { Lowering } from './types';

const MOVED = { kind: 'moved' } as const;

const UNTAP_SEARCHED_BECOME_CREATURES: Lowering<IrClause, Effects> = {
  head: 'untapSearchedBecomeCreatures',
  id: 'lower.untap-searched-become-creatures',
  needs: [
    'effect:untap',
    'effect:setTypes',
    'effect:setColors',
    'effect:grantKeyword',
    'selector:moved',
  ],
  lower(clause, ctx) {
    const land = arg(clause, 'land');
    const basePt = arg(clause, 'basePt');
    const colors = arg(clause, 'colors');
    const keywords = arg(clause, 'keywords');
    if (
      land?.kind !== 'name' ||
      basePt?.kind !== 'basePt' ||
      colors?.kind !== 'colorSpec' ||
      keywords?.kind !== 'keywordList'
    ) {
      return failure(clause);
    }
    // CR 608.2c: "put onto the battlefield this way" is the cards the search before it moved, and only when that search was for the land type the text names.
    const searched = ctx.searchedOntoBattlefield;
    if (
      ctx.lastEffectKind !== 'search' ||
      searched === null ||
      ctx.searched !== searched.ref ||
      searched.subtypes.join() !== land.name
    ) {
      return failure(clause);
    }
    const letters: Color[] = [];
    for (const word of colors.colors) {
      const letter = colorLetter(word);
      if (letter === undefined) return failure(clause);
      letters.push(letter);
    }
    const effects: Effect[] = [
      { kind: 'untap', objects: MOVED },
      {
        kind: 'setTypes',
        objects: MOVED,
        types: ['creature'],
        additive: true,
        basePt: { power: basePt.power, toughness: basePt.toughness },
        duration: 'permanent',
      },
      { kind: 'setColors', objects: MOVED, colors: letters, duration: 'permanent' },
    ];
    for (const name of keywords.names) {
      const keyword = grantedKeyword(name);
      if (keyword === undefined) return failure(clause);
      if (
        keyword.kind === 'afflict' ||
        keyword.kind === 'mobilize' ||
        keyword.kind === 'firebending' ||
        keyword.kind === 'landwalk'
      ) {
        const blocked = missingFeatures([`keyword:${keyword.kind}`]);
        if (blocked.length > 0) {
          return { ok: false, needs: blocked, at: clause.span, rule: clause.rule };
        }
      }
      effects.push({ kind: 'grantKeyword', objects: MOVED, keyword, duration: 'permanent' });
    }
    return { ok: true, value: effects, rule: clause.rule };
  },
};

export const UNTAP_SEARCHED_ANIMATE_LOWERINGS: readonly Lowering<IrClause, Effects>[] = [
  UNTAP_SEARCHED_BECOME_CREATURES,
];
