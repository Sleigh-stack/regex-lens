<div align="center">
  <img src="assets/banner.svg" alt="regex-lens" width="100%">
</div>

<div align="center">

[![CI](https://github.com/Sleigh-stack/regex-lens/actions/workflows/ci.yml/badge.svg)](https://github.com/Sleigh-stack/regex-lens/actions/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/tests-47%20passing-2dd4bf)](test)
[![Node](https://img.shields.io/badge/node-22.18%2B-5fa04e)](https://nodejs.org)
[![Dependencies](https://img.shields.io/badge/runtime%20deps-none-e879f9)](#design-notes)
[![License](https://img.shields.io/badge/license-MIT-22c55e)](LICENSE)

</div>

## What this is

A regular expression is a tiny program, and most people ship it without reading it. `regex-lens` reads it for you:

```console
$ node src/cli.ts "^([a-z]+)@(\w+)$" --test "ops@example.com" --test "not-an-email"

Pattern  /^([a-z]+)@(\w+)$/
Groups   1

What it matches
- in order (3 parts)
  - the start of the string (zero width)
  - capturing group 1 containing:
    - repeated one or more times, applied to the part below, greedily
      - any one of: "a"–"z"
  - the character "@"
  - capturing group 2 containing:
    ...

Tests
  match    "ops@example.com" [0, 15) "ops@example.com"
  no match "not-an-email"
```

It parses the pattern into an AST, explains that tree in sentences, matches it with a backtracking interpreter, and
draws the structure as an SVG.

## Why not just use `RegExp.test`

Because that answers "did it match" and nothing else. A lens needs to answer:

- **What does this actually match?** The explanation is generated from the AST, so it cannot drift from the pattern.
- **Which strings fail, and why?** `--test` reports the span that matched, not just a boolean.
- **What is the structure?** `--svg out.svg` draws sequences left to right, alternatives stacked, repeats labelled
  with their bounds.
- **Is my engine right?** The test suite runs every pattern in its corpus through both this matcher and JavaScript's
  `RegExp`, and asserts they agree — an external oracle rather than my own expectations.

## Supported syntax

| Construct | Supported | Notes |
|---|---|---|
| Literals, `.`, escapes | Yes | `\n \t \r \f \v \0` and escaped punctuation |
| Character classes, ranges, negation | Yes | `[a-z]`, `[^0-9]`, and `\d \D \w \W \s \S` inside or outside a class |
| Anchors | Yes | `^` and `$` are start/end of string, not of line |
| Groups | Yes | Capturing `( )` counted and numbered; non-capturing `(?: )` |
| Alternation, quantifiers | Yes | `\|`, `* + ? {n} {n,} {n,m}`, lazy `?` suffix parsed and reported |
| Lookahead, lookbehind, named groups | **No** | Rejected with an error, not silently ignored |
| Word boundaries `\b`, `\p{…}`, `\xNN` | **No** | Rejected, because the matcher would otherwise lie |

Lookarounds are refused on purpose: a matcher that quietly treated `(?=x)` as a group would produce explanations
that are confidently wrong.

## Usage

```bash
node src/cli.ts "pattern"                     # explain
node src/cli.ts "pattern" --test "a" --test "b"
node src/cli.ts "pattern" --svg diagram.svg
node src/cli.ts "pattern" --json
```

Requires Node 22.18+ (TypeScript is executed directly by Node's type stripping; there is no build step and no
`node_modules`).

Exit codes: `0` ok, `2` invalid pattern, `3` a `--test` string did not match — useful as a one-line CI assertion:

```yaml
- run: node src/cli.ts "^\d{4}-\d{2}-\d{2}$" --test "${{ vars.RELEASE_DATE }}" --quiet
```

## Architecture

```mermaid
flowchart LR
  A["pattern"] --> B["parse.ts<br/>AST + errors"]
  B --> C["explain.ts<br/>sentences"]
  B --> D["match.ts<br/>backtracking ends()"]
  B --> E["svg.ts<br/>layout + draw"]
  C --> F["cli.ts"]
  D --> F
  E --> F
```

`match.ts` returns **every** end position a node can reach, not the first one. That is what lets greedy matching
pick the longest span and what makes ambiguous patterns visible instead of mysterious.

## Tests

```bash
node --test "test/**/*.test.ts"
```

```
ℹ tests 47
ℹ pass 47
ℹ fail 0
```

The suite covers parsing (including every rejection path and error positions), explanation output, matching edge
cases such as `(a?)*b`, and the differential comparison against `RegExp` across 18 patterns × 17 inputs.

## Design notes

- **No build, no dependencies.** TypeScript runs directly on Node 22.18+ via type stripping, so there is nothing to
  compile and nothing to audit.
- **The matcher is exponential in the worst case.** Nested quantifiers over a long string can blow up; this is a
  reading and inspection tool, not a replacement for a production engine, and the README says so rather than
  pretending otherwise.
- **Reject rather than approximate.** Every unsupported construct is an error with a position.
- **The diagram is the AST, not a Thompson NFA.** Drawing what the matcher actually walks is more useful than
  drawing an equivalent automaton.
- **Captures are counted, not returned.** Group numbering is exposed through `--json`; capture values are not, so
  nothing promises semantics the matcher does not implement.

## Licence

MIT — see [LICENSE](LICENSE).
