/**
 * "Create a 0/1 colorless Eldrazi Spawn creature token. It has \"Sacrifice ~: Add {C}.\"" (stage P35, D-176, CR 111.4, 608.2c): the sentence that
 * says what the token just created has is part of the description of that token. It is folded into the `createToken` clause of the sentence
 * before it, which must be that one instruction and nothing else, a token described by the text and not a copy of a permanent; the sentence is
 * then gone, so everything after the binding pass sees the token with its ability (an "optional" sentence, a count). Where nothing fits, the
 * sentence stays and no lowering reads it. "When that token leaves the battlefield, put the exiled card into your hand." (Ugin, the Ineffable) is folded the same way, as a flag.
 */
import type { IrClause, IrCondition, IrSentence } from './types';

export function foldTokenAbilities(sentences: readonly IrSentence[]): readonly IrSentence[] {
  const out: IrSentence[] = [];
  for (const sentence of sentences) {
    const [clause, ...more] = sentence.clauses;
    // Malcolm (CR 608.2c): "Draw a card, then discard a card. ... you may cast the discarded card": the discard before it must keep the card it discarded.
    if (clause?.verb === 'castDiscarded' && markDiscard(out, clause)) {
      out.push({
        ...sentence,
        clauses: [{ ...clause, args: { ...clause.args, remembered: flagOf(clause) } }, ...more],
      });
      continue;
    }
    const before = out[out.length - 1];
    const [create, ...others] = before?.clauses ?? [];
    // Phelia (CR 603.7, 110.2a): "At the beginning of the next end step, return that card to the battlefield ... If it entered under your control, ...": the second sentence
    // is part of what the delayed ability does, so it goes after the return, in the same delayed sentence.
    if (
      sentence.condition?.test.kind === 'itEnteredUnderYourControl' &&
      clause?.verb === 'addCounters' &&
      more.length === 0 &&
      !clause.optional &&
      clause.condition === undefined &&
      before?.delayed !== undefined &&
      before.condition === undefined &&
      create?.verb === 'return' &&
      others.length === 0 &&
      !create.optional &&
      create.condition === undefined
    ) {
      const moved: IrCondition = {
        ...sentence.condition,
        test: { kind: 'movedEnteredUnderYourControl' },
      };
      out[out.length - 1] = { ...before, clauses: [create, { ...clause, condition: moved }] };
      continue;
    }
    const ability = clause?.args.ability;
    const keywords = clause?.args.keywords;
    const token = create?.args.token;
    // Ugin, the Ineffable (CR 603.7, 603.7c): "Create a 2/2 colorless Spirit creature token. When that token leaves the battlefield, put the exiled card into your hand.": the
    // delayed ability about the token is part of the one instruction that creates it (`exiledToHandWhenLeaves`), the lowering checking that an exile of the top card came first.
    if (
      clause?.verb === 'tokenLeavesReturnExiled' &&
      more.length === 0 &&
      sentence.condition === undefined &&
      !clause.optional &&
      clause.condition === undefined &&
      create?.verb === 'createToken' &&
      token?.kind === 'token' &&
      create.args.alternative === undefined &&
      create.args.exiledToHandWhenLeaves === undefined &&
      !create.optional &&
      others.length === 0 &&
      before !== undefined
    ) {
      const folded: IrClause = {
        ...create,
        args: {
          ...create.args,
          exiledToHandWhenLeaves: {
            kind: 'flag',
            value: true,
            span: clause.span,
            rule: clause.rule,
          },
        },
      };
      out[out.length - 1] = { ...before, clauses: [folded] };
      continue;
    }
    if (
      clause?.verb === 'hasAbility' &&
      ability?.kind === 'quoted' &&
      more.length === 0 &&
      sentence.condition === undefined &&
      !clause.optional &&
      clause.condition === undefined &&
      create?.verb === 'createToken' &&
      token?.kind === 'token' &&
      token.copyOf === undefined &&
      token.predefined === undefined &&
      create.args.alternative === undefined &&
      others.length === 0 &&
      before !== undefined
    ) {
      const folded: IrClause = {
        ...create,
        args: {
          ...create.args,
          token: {
            ...token,
            // Rite of the Raging Storm: "It has trample, haste, and \"...\"": the keywords of the token go with its abilities.
            ...(keywords?.kind === 'keywordList'
              ? { keywords: [...(token.keywords ?? []), ...keywords.names] }
              : {}),
            abilities: [...(token.abilities ?? []), ability],
          },
        },
      };
      out[out.length - 1] = { ...before, clauses: [folded] };
      continue;
    }
    out.push(sentence);
  }
  return out;
}

function flagOf(clause: IrClause) {
  return { kind: 'flag' as const, value: true, span: clause.span, rule: clause.rule };
}

/** Marks the discard of the nearest sentence before that discards, when there is exactly one such instruction in it. */
function markDiscard(out: IrSentence[], clause: IrClause): boolean {
  for (let i = out.length - 1; i >= 0; i -= 1) {
    const found = out[i]?.clauses.filter((c) => c.verb === 'discard') ?? [];
    const sentence = out[i];
    const [only] = found;
    if (sentence === undefined || only === undefined) continue;
    if (found.length !== 1) return false;
    out[i] = {
      ...sentence,
      clauses: sentence.clauses.map((c) =>
        c === only ? { ...c, args: { ...c.args, remember: flagOf(clause) } } : c,
      ),
    };
    return true;
  }
  return false;
}
