/**
 * Where the reference `exiledThisResolution` may be written (CR 400.7, 608.2c; Timothar, Baron of Bats: "It gains \"When this token deals combat damage to a player, sacrifice it and return
 * the exiled card to the battlefield tapped.\""): only inside the `abilities` an effect `grantAbility` gives, where the engine writes the card the resolution exiled into the ability as
 * it is given (`rules/granted-exiled.ts`), and never with the `ids` the engine fills in. Anywhere else nothing would say which card it is, so the card is refused instead of running an
 * ability that names nothing.
 */
import type { CardFace } from '../cards/definition';
import { type AstIssue, issue } from './validate-parts';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function walk(node: unknown, path: string, granted: boolean, out: AstIssue[]): void {
  if (Array.isArray(node)) {
    node.forEach((child, i) => {
      walk(child, `${path}[${i}]`, granted, out);
    });
    return;
  }
  if (!isRecord(node)) return;
  if (node.kind === 'exiledThisResolution') {
    if (!granted) {
      issue(
        out,
        path,
        "'exiledThisResolution' is only valid in the abilities an effect grantAbility gives",
      );
    }
    if (node.ids !== undefined) {
      issue(out, `${path}.ids`, 'the engine names the exiled card; a card does not');
    }
    return;
  }
  // The effect form of `grantAbility` has `objects` and `abilities` (the static form has a `subject` and keeps giving its ability).
  const gives = node.kind === 'grantAbility' && 'objects' in node;
  for (const [key, child] of Object.entries(node)) {
    walk(child, `${path}.${key}`, granted || (gives && key === 'abilities'), out);
  }
}

/** The issues of the `exiledThisResolution` references of a face. */
export function checkExiledRefs(face: CardFace, path: string, out: AstIssue[]): void {
  walk(face.abilities, `${path}.abilities`, false, out);
  walk(face.spell, `${path}.spell`, false, out);
}
