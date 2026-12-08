import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parse, RegexError } from "../src/parse.ts";

describe("parse", () => {
  it("parses a literal", () => {
    const { root } = parse("a");
    assert.deepEqual(root, { kind: "literal", value: "a" });
  });

  it("parses a sequence", () => {
    const { root } = parse("abc");
    assert.equal(root.kind, "sequence");
    if (root.kind !== "sequence") return;
    assert.equal(root.items.length, 3);
  });

  it("parses alternation at the top level", () => {
    const { root } = parse("ab|cd");
    assert.equal(root.kind, "alternation");
    if (root.kind !== "alternation") return;
    assert.equal(root.options.length, 2);
  });

  it("counts capturing groups and ignores non-capturing ones", () => {
    assert.equal(parse("(a)(b)").capturingGroups, 2);
    assert.equal(parse("(?:a)(b)").capturingGroups, 1);
    assert.equal(parse("(a(?:b)(c))").capturingGroups, 2);
  });

  it("parses quantifiers with bounds", () => {
    const { root } = parse("a{2,4}");
    assert.deepEqual(root, { kind: "repeat", body: { kind: "literal", value: "a" }, min: 2, max: 4, greedy: true });
  });

  it("parses an open-ended quantifier", () => {
    const { root } = parse("a{3,}");
    assert.equal(root.kind, "repeat");
    if (root.kind !== "repeat") return;
    assert.equal(root.min, 3);
    assert.equal(root.max, null);
  });

  it("marks lazy quantifiers", () => {
    const { root } = parse("a+?");
    assert.equal(root.kind, "repeat");
    if (root.kind !== "repeat") return;
    assert.equal(root.greedy, false);
  });

  it("parses character classes with ranges and shorthands", () => {
    const { root } = parse("[a-c\\d]");
    assert.equal(root.kind, "class");
    if (root.kind !== "class") return;
    assert.equal(root.negated, false);
    assert.deepEqual(root.items, [
      { kind: "range", from: "a", to: "c" },
      { kind: "shorthand", name: "d" },
    ]);
  });

  it("parses a negated class", () => {
    const { root } = parse("[^0-9]");
    assert.equal(root.kind, "class");
    if (root.kind !== "class") return;
    assert.equal(root.negated, true);
  });

  it("parses escapes into their characters", () => {
    const { root } = parse("\\n\\t\\.");
    assert.equal(root.kind, "sequence");
    if (root.kind !== "sequence") return;
    assert.deepEqual(root.items, [
      { kind: "literal", value: "\n" },
      { kind: "literal", value: "\t" },
      { kind: "literal", value: "." },
    ]);
  });

  it("parses anchors", () => {
    const { root } = parse("^a$");
    assert.equal(root.kind, "sequence");
    if (root.kind !== "sequence") return;
    assert.deepEqual(root.items[0], { kind: "anchor", value: "^" });
    assert.deepEqual(root.items[2], { kind: "anchor", value: "$" });
  });

  it("rejects an unclosed group", () => {
    assert.throws(() => parse("(ab"), RegexError);
  });

  it("rejects an unmatched close parenthesis", () => {
    assert.throws(() => parse("ab)"), /unmatched/);
  });

  it("rejects an unclosed class", () => {
    assert.throws(() => parse("[abc"), /unclosed character class/);
  });

  it("rejects a quantifier with nothing before it", () => {
    assert.throws(() => parse("*a"), /nothing to repeat/);
  });

  it("rejects a reversed range", () => {
    assert.throws(() => parse("[z-a]"), /reversed/);
  });

  it("rejects a quantifier whose max is below its min", () => {
    assert.throws(() => parse("a{5,2}"), /maximum below its minimum/);
  });

  it("rejects unsupported constructs instead of guessing", () => {
    assert.throws(() => parse("(?=a)"), /not supported/);
    assert.throws(() => parse("\\bword"), /not supported/);
    assert.throws(() => parse("\\x41"), /unsupported escape/);
  });

  it("reports the position of the problem", () => {
    try {
      parse("ab(cd");
      assert.fail("should have thrown");
    } catch (error) {
      assert.ok(error instanceof RegexError);
      assert.equal(error.position, 2);
      assert.match(error.message, /character 3/);
    }
  });
});
