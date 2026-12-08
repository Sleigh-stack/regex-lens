/**
 * A regex parser for the subset of JavaScript regex that people actually read.
 *
 * The AST is the whole point of the tool: once a pattern is a tree, it can be
 * explained in English, matched step by step, and drawn. Unsupported syntax is
 * rejected with an error that names the character, because silently ignoring a
 * construct would make every later explanation wrong.
 */

export type ClassItem =
  | { kind: "range"; from: string; to: string }
  | { kind: "shorthand"; name: string };

export type Node =
  | { kind: "empty" }
  | { kind: "literal"; value: string }
  | { kind: "dot" }
  | { kind: "class"; negated: boolean; items: ClassItem[] }
  | { kind: "anchor"; value: "^" | "$" }
  | { kind: "group"; capturing: boolean; index: number; body: Node }
  | { kind: "alternation"; options: Node[] }
  | { kind: "sequence"; items: Node[] }
  | { kind: "repeat"; body: Node; min: number; max: number | null; greedy: boolean };

export class RegexError extends Error {
  readonly position: number;

  constructor(message: string, position: number) {
    super(`${message} (at character ${position + 1})`);
    this.name = "RegexError";
    this.position = position;
  }
}

export interface ParseResult {
  root: Node;
  capturingGroups: number;
}

const SHORTHANDS = new Set(["d", "D", "w", "W", "s", "S"]);

export function parse(pattern: string): ParseResult {
  let index = 0;
  let groupIndex = 0;

  const peek = (): string => pattern[index] ?? "";
  const eof = (): boolean => index >= pattern.length;

  function consume(): string {
    return pattern[index++] ?? "";
  }

  function parseAlternation(): Node {
    const options: Node[] = [parseSequence()];
    while (!eof() && peek() === "|") {
      consume();
      options.push(parseSequence());
    }
    return options.length === 1 ? options[0] : { kind: "alternation", options };
  }

  function parseSequence(): Node {
    const items: Node[] = [];
    while (!eof() && peek() !== "|" && peek() !== ")") {
      items.push(parseQuantified());
    }
    if (items.length === 0) return { kind: "empty" };
    return items.length === 1 ? items[0] : { kind: "sequence", items };
  }

  function parseQuantified(): Node {
    const atom = parseAtom();
    const quantifier = parseQuantifier();
    if (!quantifier) return atom;

    if (atom.kind === "anchor") {
      throw new RegexError("an anchor cannot be repeated", index - 1);
    }
    return { kind: "repeat", body: atom, ...quantifier };
  }

  function parseQuantifier(): { min: number; max: number | null; greedy: boolean } | null {
    if (eof()) return null;

    let min: number;
    let max: number | null;

    if (peek() === "*") {
      consume();
      min = 0;
      max = null;
    } else if (peek() === "+") {
      consume();
      min = 1;
      max = null;
    } else if (peek() === "?") {
      consume();
      min = 0;
      max = 1;
    } else if (peek() === "{") {
      const start = index;
      consume();
      const first = readNumber();
      if (first === null) {
        throw new RegexError("expected a number after '{'", start);
      }
      if (peek() === "}") {
        consume();
        min = first;
        max = first;
      } else if (peek() === ",") {
        consume();
        const second = readNumber();
        if (peek() !== "}") {
          throw new RegexError("expected '}' to close the quantifier", index);
        }
        consume();
        min = first;
        max = second;
        if (max !== null && max < min) {
          throw new RegexError(`quantifier {${min},${max}} has its maximum below its minimum`, start);
        }
      } else {
        throw new RegexError("expected '}' or ',}' in quantifier", index);
      }
    } else {
      return null;
    }

    let greedy = true;
    if (peek() === "?") {
      consume();
      greedy = false;
    }
    return { min, max, greedy };
  }

  function readNumber(): number | null {
    const start = index;
    while (!eof() && peek() >= "0" && peek() <= "9") index++;
    if (index === start) return null;
    return Number.parseInt(pattern.slice(start, index), 10);
  }

  function parseAtom(): Node {
    if (eof()) throw new RegexError("unexpected end of pattern", index);
    const character = peek();

    if (character === "(") return parseGroup();
    if (character === "[") return parseClass();
    if (character === ".") {
      consume();
      return { kind: "dot" };
    }
    if (character === "^" || character === "$") {
      consume();
      return { kind: "anchor", value: character };
    }
    if (character === "\\") return parseEscapeInAtom();
    if (character === "*" || character === "+" || character === "?") {
      throw new RegexError(`'${character}' has nothing to repeat`, index);
    }
    if (character === "{") {
      throw new RegexError("'{' must follow an atom", index);
    }
    consume();
    return { kind: "literal", value: character };
  }

  function parseGroup(): Node {
    const start = index;
    consume(); // (
    let capturing = true;

    if (peek() === "?") {
      consume();
      if (peek() === ":") {
        consume();
        capturing = false;
      } else if (peek() === "=" || peek() === "!" || peek() === "<") {
        throw new RegexError(
          "lookahead, lookbehind and named groups are not supported by the matcher",
          start,
        );
      } else {
        throw new RegexError("unsupported group modifier after '(?'", start);
      }
    }

    const body = parseAlternation();
    if (peek() !== ")") {
      throw new RegexError("unclosed group", start);
    }
    consume();

    const index_ = capturing ? ++groupIndex : 0;
    return { kind: "group", capturing, index: index_, body };
  }

  function parseClass(): Node {
    const start = index;
    consume(); // [
    let negated = false;
    if (peek() === "^") {
      consume();
      negated = true;
    }

    const items: ClassItem[] = [];
    let first = true;

    while (true) {
      if (eof()) throw new RegexError("unclosed character class", start);
      if (peek() === "]" && !first) {
        consume();
        break;
      }
      if (peek() === "]" && first) {
        throw new RegexError("an empty character class matches nothing", start);
      }
      first = false;

      if (peek() === "\\") {
        consume();
        const escaped = consume();
        if (SHORTHANDS.has(escaped)) {
          items.push({ kind: "shorthand", name: escaped });
          continue;
        }
        const value = unescape(escaped, index);
        items.push({ kind: "range", from: value, to: value });
        continue;
      }

      const from = consume();
      if (peek() === "-" && pattern[index + 1] !== "]" && index + 1 < pattern.length) {
        consume();
        const to = consume();
        if (to < from) {
          throw new RegexError(`character range '${from}-${to}' is reversed`, index);
        }
        items.push({ kind: "range", from, to });
        continue;
      }
      items.push({ kind: "range", from, to: from });
    }

    return { kind: "class", negated, items };
  }

  function parseEscapeInAtom(): Node {
    const start = index;
    consume(); // backslash
    if (eof()) throw new RegexError("a pattern cannot end with a backslash", start);

    const escaped = consume();
    if (SHORTHANDS.has(escaped)) {
      return { kind: "class", negated: false, items: [{ kind: "shorthand", name: escaped }] };
    }
    if (escaped === "b" || escaped === "B") {
      throw new RegexError("word boundaries are not supported by the matcher", start);
    }
    return { kind: "literal", value: unescape(escaped, index) };
  }

  const root = parseAlternation();
  if (!eof()) {
    if (peek() === ")") throw new RegexError("unmatched ')'", index);
    throw new RegexError(`unexpected '${peek()}'`, index);
  }

  return { root, capturingGroups: groupIndex };
}

function unescape(character: string, position: number): string {
  switch (character) {
    case "n":
      return "\n";
    case "t":
      return "\t";
    case "r":
      return "\r";
    case "f":
      return "\f";
    case "v":
      return "\v";
    case "0":
      return "\0";
    default:
      if (/[a-zA-Z0-9]/.test(character)) {
        // \x41, \u0041, \p{...} and friends are deliberately out of scope.
        throw new RegexError(`unsupported escape '\\${character}'`, position);
      }
      return character;
  }
}

/** ASCII-only character predicates, matching the flag-free JavaScript defaults. */
export function matchShorthand(name: string, character: string): boolean {
  const isDigit = character >= "0" && character <= "9";
  const isWord = isDigit || /[A-Za-z_]/.test(character);
  const isSpace = /[ \t\n\r\f\v]/.test(character);

  switch (name) {
    case "d":
      return isDigit;
    case "D":
      return !isDigit;
    case "w":
      return isWord;
    case "W":
      return !isWord;
    case "s":
      return isSpace;
    case "S":
      return !isSpace;
    default:
      return false;
  }
}
