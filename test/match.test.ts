import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { matchAll, test } from "../src/match.ts";
import { parse } from "../src/parse.ts";

function matches(pattern: string, input: string): boolean {
  return test(parse(pattern).root, input).matched;
}

describe("match", () => {
  it("matches literals anywhere in the string", () => {
    assert.equal(matches("abc", "xxabcxx"), true);
    assert.equal(matches("abc", "ab"), false);
  });

  it("honours anchors", () => {
    assert.equal(matches("^ab", "abc"), true);
    assert.equal(matches("^ab", "xab"), false);
    assert.equal(matches("ab$", "xab"), true);
    assert.equal(matches("ab$", "abc"), false);
  });

  it("matches any character except a newline for a dot", () => {
    assert.equal(matches("a.c", "abc"), true);
    assert.equal(matches("a.c", "a\nc"), false);
  });

  it("handles greedy and lazy quantifiers with the same language", () => {
    assert.equal(matches("ab*c", "ac"), true);
    assert.equal(matches("ab*c", "abbbc"), true);
    assert.equal(matches("ab+?c", "abbc"), true);
  });

  it("handles alternation and groups", () => {
    assert.equal(matches("^(cat|dog)s$", "dogs"), true);
    assert.equal(matches("^(cat|dog)s$", "cows"), false);
    assert.equal(matches("^(?:ab)+$", "ababab"), true);
  });

  it("does not loop forever on a body that matches empty", () => {
    assert.equal(matches("a*", ""), true);
    assert.equal(matches("(a?)*b", "aaab"), true);
  });

  it("reports the match span", () => {
    const result = test(parse("b+").root, "abbbc");
    assert.deepEqual({ matched: result.matched, start: result.start, end: result.end, text: result.text }, {
      matched: true,
      start: 1,
      end: 4,
      text: "bbb",
    });
  });

  it("returns a negative result when nothing matches", () => {
    const result = test(parse("z").root, "abc");
    assert.deepEqual(result, { matched: false, start: -1, end: -1, text: "" });
  });

  it("finds every match left to right", () => {
    const spans = matchAll(parse("\\d+").root, "a1b22c333").map((result) => result.text);
    assert.deepEqual(spans, ["1", "22", "333"]);
  });

  it("handles classes with shorthands", () => {
    assert.equal(matches("^\\w+$", "a_b9"), true);
    assert.equal(matches("^\\w+$", "a-b"), false);
    assert.equal(matches("^\\S+$", "abc"), true);
    assert.equal(matches("^\\S+$", "a b"), false);
    assert.equal(matches("^[^0-9]+$", "abc"), true);
    assert.equal(matches("^[^0-9]+$", "ab1"), false);
  });
});

describe("differential check against the JavaScript engine", () => {
  const patterns = [
    "abc",
    "a|b",
    "ab*c",
    "ab+c",
    "ab?c",
    "a(b|c)+d",
    "[a-c]+",
    "^[a-c]+$",
    "\\d{2,3}",
    "^\\d{2,3}$",
    "[^0-9]",
    "(ab)*",
    "^(cat|dog)s?$",
    "a.c",
    "(a|b)*c",
    "^\\w+@\\w+$",
    "[a-z]+[0-9]+",
    "^(?:ab)+$",
  ];

  const inputs = [
    "",
    "a",
    "abc",
    "abcd",
    "aaa",
    "12",
    "123",
    "1234",
    "ababab",
    "cats",
    "dog",
    "a@b",
    "user@host",
    "abc123",
    "zzz-9",
    "a b",
    "ababa",
  ];

  for (const pattern of patterns) {
    it(`agrees with RegExp for /${pattern}/`, () => {
      const ast = parse(pattern).root;
      for (const input of inputs) {
        const expected = new RegExp(pattern).test(input);
        assert.equal(test(ast, input).matched, expected, `pattern ${pattern} input ${JSON.stringify(input)}`);
      }
    });
  }
});
