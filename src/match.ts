/**
 * An AST matcher, not a regex engine.
 *
 * It answers two questions: does this pattern match this string, and which
 * alternatives did it take? It returns every end position a node can reach, so a
 * caller can see ambiguity instead of a single silent choice. That also means it
 * is exponential on pathological nested quantifiers; it is a teaching and
 * inspection tool, and the README says so.
 */

import { matchShorthand, type Node } from "./parse.ts";

export interface MatchResult {
  matched: boolean;
  /** Index where the match started, or -1. */
  start: number;
  /** End index (exclusive), or -1. */
  end: number;
  /** The matched text, or "". */
  text: string;
}

/** Every position reachable after matching `node` starting at `position`. */
export function ends(node: Node, input: string, position: number): number[] {
  switch (node.kind) {
    case "empty":
      return [position];

    case "literal":
      return input[position] === node.value ? [position + 1] : [];

    case "dot":
      return position < input.length && input[position] !== "\n" ? [position + 1] : [];

    case "anchor":
      if (node.value === "^") return position === 0 ? [position] : [];
      return position === input.length ? [position] : [];

    case "class": {
      if (position >= input.length) return [];
      const character = input[position];
      const inside = node.items.some((item) =>
        item.kind === "shorthand"
          ? matchShorthand(item.name, character)
          : character >= item.from && character <= item.to,
      );
      return inside !== node.negated ? [position + 1] : [];
    }

    case "group":
      return ends(node.body, input, position);

    case "alternation": {
      const collected: number[] = [];
      for (const option of node.options) collected.push(...ends(option, input, position));
      return collected;
    }

    case "sequence": {
      let positions = [position];
      for (const item of node.items) {
        const next: number[] = [];
        for (const at of positions) next.push(...ends(item, input, at));
        positions = unique(next);
        if (positions.length === 0) return [];
      }
      return positions;
    }

    case "repeat": {
      // Guard against a body that can match the empty string: stop instead of
      // looping forever, and treat the empty match as one iteration.
      const results: number[] = [];
      const maximum = node.max ?? input.length + 1;

      const step = (count: number, at: number): void => {
        if (count >= node.min) results.push(at);
        if (count >= maximum) return;
        const nextPositions = unique(ends(node.body, input, at).filter((next) => next !== at || node.max !== null));
        for (const next of nextPositions) {
          if (next === at) {
            // Empty iteration: allow one and stop, otherwise the recursion never ends.
            if (count + 1 >= node.min) results.push(next);
            continue;
          }
          step(count + 1, next);
        }
      };

      step(0, position);
      return unique(results);
    }
  }
}

export function test(patternNode: Node, input: string): MatchResult {
  for (let start = 0; start <= input.length; start++) {
    const candidates = ends(patternNode, input, start);
    if (candidates.length === 0) continue;

    // Greedy semantics: prefer the longest match reachable from this start.
    const end = Math.max(...candidates);
    return { matched: true, start, end, text: input.slice(start, end) };
  }
  return { matched: false, start: -1, end: -1, text: "" };
}

/** All distinct matches left to right, useful for showing how a pattern behaves. */
export function matchAll(patternNode: Node, input: string): MatchResult[] {
  const results: MatchResult[] = [];
  let cursor = 0;
  while (cursor <= input.length) {
    const slice = input.slice(cursor);
    const result = test(patternNode, slice);
    if (!result.matched) break;
    results.push({
      matched: true,
      start: cursor + result.start,
      end: cursor + result.end,
      text: result.text,
    });
    // Advance at least one character even on an empty match.
    cursor += result.end > result.start ? result.end : result.start + 1;
    if (result.end === result.start && result.start === slice.length) break;
  }
  return results;
}

function unique(values: number[]): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}
