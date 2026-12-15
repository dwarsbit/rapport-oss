import { newClaim, type ArgumentMap, type Claim, type Relation } from "./map.js";

/**
 * A map from claims an assistant gives as a flat list, each naming the
 * claim it speaks to: how Binder and Cursive turn a drafted map into
 * Argdown.
 */

/** A claim of a draft, as the assistant gives it. */
export interface DraftClaim {
  id: string;
  /** The claim it speaks to; none for the conclusion. */
  parent: string | null;
  relation: Relation;
  text: string;
  /** A premise the text leaves out. */
  unstated: boolean;
  /** Its source, when its words were found in the text. */
  source: string | null;
}

/**
 * A draft's claims as a map: the one without a parent is the conclusion,
 * the others hang under the claim they name. A claim whose parent is
 * missing, or that would make a loop, speaks to the conclusion.
 */
export function draftMap(title: string, claims: DraftClaim[]): ArgumentMap | null {
  const root = claims.find((claim) => !claim.parent) ?? claims[0];
  if (!root) return null;
  const nodes = new Map<string, Claim>();
  for (const claim of claims)
    nodes.set(claim.id, {
      ...newClaim(claim.relation, claim.text.trim()),
      unstated: claim === root ? false : claim.unstated,
      source: claim.source,
    });
  const byId = new Map(claims.map((claim) => [claim.id, claim]));
  // The claim a claim hangs under: its parent, unless the chain of parents loops.
  const under = (claim: DraftClaim): string => {
    const seen = new Set([claim.id]);
    for (let at = claim.parent; at; at = byId.get(at)?.parent ?? null) {
      if (at === root.id) break;
      if (seen.has(at) || !byId.has(at)) return root.id;
      seen.add(at);
    }
    return claim.parent && byId.has(claim.parent) ? claim.parent : root.id;
  };
  for (const claim of claims)
    if (claim !== root) nodes.get(under(claim))!.children.push(nodes.get(claim.id)!);
  return { title: title.trim(), root: nodes.get(root.id)!, rest: [] };
}
