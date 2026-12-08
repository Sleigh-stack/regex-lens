#!/usr/bin/env node
/**
 * regex-lens — explain and test a regular expression from the terminal.
 */

import { writeFileSync } from "node:fs";
import { explain, explainText } from "./explain.ts";
import { matchAll, test } from "./match.ts";
import { parse, RegexError } from "./parse.ts";
import { toSvg } from "./svg.ts";

const USAGE = `regex-lens <pattern> [options]

  --test <string>   check a string against the pattern (repeatable)
  --svg <path>      write a diagram of the pattern structure
  --json            machine-readable output
  --quiet           only print test results
  --help            show this message

Exit codes: 0 ok, 2 invalid pattern or arguments, 3 a --test string did not match.`;

interface Options {
  pattern: string;
  tests: string[];
  svg: string | null;
  json: boolean;
  quiet: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { pattern: "", tests: [], svg: null, json: false, quiet: false };
  const positional: string[] = [];

  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === "--help" || argument === "-h") {
      console.log(USAGE);
      process.exit(0);
    } else if (argument === "--test") {
      const value = argv[++index];
      if (value === undefined) throw new RegexError("--test needs a string", 0);
      options.tests.push(value);
    } else if (argument === "--svg") {
      const value = argv[++index];
      if (value === undefined) throw new RegexError("--svg needs a path", 0);
      options.svg = value;
    } else if (argument === "--json") {
      options.json = true;
    } else if (argument === "--quiet") {
      options.quiet = true;
    } else if (argument.startsWith("--")) {
      throw new RegexError(`unknown option ${argument}`, 0);
    } else {
      positional.push(argument);
    }
  }

  if (positional.length === 0) throw new RegexError("missing pattern", 0);
  options.pattern = positional[0];
  return options;
}

function main(argv: string[]): number {
  let options: Options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`error: ${(error as Error).message}`);
    console.error(USAGE);
    return 2;
  }

  let parsed;
  try {
    parsed = parse(options.pattern);
  } catch (error) {
    console.error(`error: invalid pattern: ${(error as Error).message}`);
    return 2;
  }

  const results = options.tests.map((input) => ({
    input,
    result: test(parsed.root, input),
    all: matchAll(parsed.root, input),
  }));

  if (options.svg) {
    try {
      writeFileSync(
        options.svg,
        toSvg(parsed.root, { title: `/${options.pattern}/` }),
        "utf8",
      );
    } catch (error) {
      console.error(`error: cannot write ${options.svg}: ${(error as Error).message}`);
      return 2;
    }
  }

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          pattern: options.pattern,
          capturingGroups: parsed.capturingGroups,
          explanation: explain(parsed.root),
          tests: results.map((entry) => ({
            input: entry.input,
            matched: entry.result.matched,
            start: entry.result.start,
            end: entry.result.end,
            text: entry.result.text,
            matchCount: entry.all.length,
          })),
        },
        null,
        2,
      ),
    );
  } else {
    if (!options.quiet) {
      console.log(`Pattern  /${options.pattern}/`);
      console.log(`Groups   ${parsed.capturingGroups}`);
      console.log("\nWhat it matches");
      console.log(explainText(parsed.root));
    }

    if (results.length > 0) {
      if (!options.quiet) console.log("\nTests");
      for (const entry of results) {
        const mark = entry.result.matched ? "match" : "no match";
        const detail = entry.result.matched
          ? `[${entry.result.start}, ${entry.result.end}) "${entry.result.text}"`
          : "";
        console.log(`  ${mark.padEnd(8)} ${JSON.stringify(entry.input)} ${detail}`);
      }
    }

    if (options.svg) console.log(`\nWrote ${options.svg}`);
  }

  return results.some((entry) => !entry.result.matched) ? 3 : 0;
}

process.exit(main(process.argv.slice(2)));
