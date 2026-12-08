/**
 * Turn the AST into sentences a reviewer can check against the intent.
 *
 * Each clause names what it matches and is indented by depth, so a group's
 * contents read as a paragraph rather than a run-on sentence.
 */

import type { ClassItem, Node } from "./parse.ts";

export interface Clause {
  depth: number;
  text: string;
}

export function explain(root: Node): Clause[] {
  const clauses: Clause[] = [];
  describe(root, 0, clauses);
  return clauses;
}

export function explainText(root: Node): string {
  return explain(root)
    .map((clause) => `${"  ".repeat(clause.depth)}- ${clause.text}`)
    .join("\n");
}

function describe(node: Node, depth: number, out: Clause[]): void {
  switch (node.kind) {
    case "empty":
      out.push({ depth, text: "matches nothing (empty pattern)" });
      return;

    case "literal":
      out.push({ depth, text: `the character "${escapeForDisplay(node.value)}"` });
      return;

    case "dot":
      out.push({ depth, text: "any character except a newline" });
      return;

    case "class":
      out.push({ depth, text: describeClass(node.negated, node.items) });
      return;

    case "anchor":
      out.push({
        depth,
        text: node.value === "^" ? "the start of the string (zero width)" : "the end of the string (zero width)",
      });
      return;

    case "group": {
      const label = node.capturing ? `capturing group ${node.index}` : "non-capturing group";
      out.push({ depth, text: `${label} containing:` });
      describe(node.body, depth + 1, out);
      return;
    }

    case "alternation":
      node.options.forEach((option, index) => {
        out.push({ depth, text: index === 0 ? "either:" : "or:" });
        describe(option, depth + 1, out);
      });
      return;

    case "sequence":
      out.push({ depth, text: `in order (${node.items.length} part${node.items.length === 1 ? "" : "s"})` });
      for (const item of node.items) describe(item, depth + 1, out);
      return;

    case "repeat": {
      out.push({ depth, text: describeRepeat(node.min, node.max, node.greedy) });
      describe(node.body, depth + 1, out);
      return;
    }
  }
}

function describeRepeat(min: number, max: number | null, greedy: boolean): string {
  let base: string;
  if (min === 0 && max === null) base = "repeated any number of times";
  else if (min === 1 && max === null) base = "repeated one or more times";
  else if (min === 0 && max === 1) base = "optionally (zero or one time)";
  else if (max === null) base = `repeated at least ${min} times`;
  else if (min === max) base = `repeated exactly ${min} time${min === 1 ? "" : "s"}`;
  else base = `repeated between ${min} and ${max} times`;

  const applied = `applied to the part${min + (max ?? min) === 1 ? "" : "s"} below`;
  return greedy ? `${base}, ${applied}, greedily` : `${base}, ${applied}, lazily`;
}

function describeClass(negated: boolean, items: ClassItem[]): string {
  const parts = items.map((item) => {
    if (item.kind === "shorthand") {
      return {
        d: "a digit",
        D: "anything but a digit",
        w: "a word character",
        W: "anything but a word character",
        s: "whitespace",
        S: "anything but whitespace",
      }[item.name] ?? `\\${item.name}`;
    }
    return item.from === item.to
      ? `"${escapeForDisplay(item.from)}"`
      : `"${escapeForDisplay(item.from)}"–"${escapeForDisplay(item.to)}"`;
  });

  const joined = parts.join(", ");
  return negated ? `any character that is none of: ${joined}` : `any one of: ${joined}`;
}

function escapeForDisplay(value: string): string {
  switch (value) {
    case "\n":
      return "\\n";
    case "\t":
      return "\\t";
    case "\r":
      return "\\r";
    default:
      return value;
  }
}
