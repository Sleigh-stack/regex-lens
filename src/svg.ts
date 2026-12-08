/**
 * Draw the AST as a diagram.
 *
 * Not a Thompson NFA: it is a picture of the structure the parser produced, so
 * what you see is exactly what the matcher walks. Sequences read left to right,
 * alternatives stack, repeats are labelled with their bounds.
 */

import type { ClassItem, Node } from "./parse.ts";

const BOX_HEIGHT = 30;
const GAP = 14;
const PADDING = 10;
const FONT = 12;

interface Size {
  width: number;
  height: number;
}

export interface SvgOptions {
  title?: string;
}

export function toSvg(root: Node, options: SvgOptions = {}): string {
  const size = measure(root);
  const width = Math.max(360, size.width + 48);
  const height = size.height + 96;
  const title = options.title ?? "regex-lens pattern structure";

  const body = draw(root, 24, 56);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(width)} ${Math.ceil(height)}" width="${Math.ceil(width)}" height="${Math.ceil(height)}" role="img" aria-label="${escapeXml(title)}">`,
    `  <rect width="100%" height="100%" fill="#0b0b12"/>`,
    `  <text x="24" y="34" font-family="ui-monospace, Menlo, monospace" font-size="15" fill="#f3e8ff">${escapeXml(title)}</text>`,
    body,
    `</svg>`,
    "",
  ].join("\n");
}

function measure(node: Node): Size {
  switch (node.kind) {
    case "sequence": {
      const sizes = node.items.map(measure);
      return {
        width: sizes.reduce((total, size) => total + size.width, 0) + GAP * Math.max(0, sizes.length - 1),
        height: Math.max(BOX_HEIGHT, ...sizes.map((size) => size.height)),
      };
    }
    case "alternation": {
      const sizes = node.options.map(measure);
      return {
        width: Math.max(...sizes.map((size) => size.width)) + 46,
        height: sizes.reduce((total, size) => total + size.height, 0) + GAP * Math.max(0, sizes.length - 1),
      };
    }
    case "repeat": {
      const inner = measure(node.body);
      return { width: inner.width + 8, height: inner.height + 22 };
    }
    case "group": {
      const inner = measure(node.body);
      return { width: inner.width + PADDING * 2, height: inner.height + PADDING * 2 + 14 };
    }
    default:
      return { width: labelWidth(label(node)) + 16, height: BOX_HEIGHT };
  }
}

function draw(node: Node, x: number, y: number): string {
  switch (node.kind) {
    case "sequence": {
      const parts: string[] = [];
      let cursor = x;
      const height = measure(node).height;
      for (const item of node.items) {
        const size = measure(item);
        parts.push(draw(item, cursor, y + (height - size.height) / 2));
        cursor += size.width + GAP;
      }
      return parts.join("\n");
    }

    case "alternation": {
      const parts: string[] = [];
      let cursor = y;
      node.options.forEach((option, index) => {
        const size = measure(option);
        parts.push(draw(option, x + 40, cursor));
        parts.push(text(x + 4, cursor + size.height / 2 + 4, index === 0 ? "or" : "or", "#a78bfa", 11));
        cursor += size.height + GAP;
      });
      parts.push(line(x + 26, y + 6, x + 26, cursor - GAP - 6, "#7c3aed"));
      return parts.join("\n");
    }

    case "repeat": {
      const inner = measure(node.body);
      const parts = [draw(node.body, x + 4, y + 20)];
      const quantifier = node.min === 0 && node.max === null ? "*"
        : node.min === 1 && node.max === null ? "+"
        : node.min === 0 && node.max === 1 ? "?"
        : node.min === node.max ? `{${node.min}}`
        : node.max === null ? `{${node.min},}`
        : `{${node.min},${node.max}}`;
      parts.push(text(x + 6, y + 14, `${quantifier}${node.greedy ? "" : "?"}`, "#f0abfc", 13));
      parts.push(line(x + 4, y + 18, x + 4 + inner.width, y + 18, "#a855f7"));
      return parts.join("\n");
    }

    case "group": {
      const inner = measure(node.body);
      const parts = [
        `<rect x="${x}" y="${y}" width="${inner.width + PADDING * 2}" height="${inner.height + PADDING * 2 + 10}" rx="10" fill="none" stroke="${node.capturing ? "#c084fc" : "#5b5470"}" stroke-dasharray="${node.capturing ? "0" : "4 3"}"/>`,
        text(x + 8, y + 16, node.capturing ? `group ${node.index}` : "group (non-capturing)", "#c084fc", 11),
        draw(node.body, x + PADDING, y + PADDING + 12),
      ];
      return parts.join("\n");
    }

    default: {
      const text_ = label(node);
      const width = labelWidth(text_) + 16;
      return [
        `<rect x="${x}" y="${y}" width="${width}" height="${BOX_HEIGHT}" rx="7" fill="#171426" stroke="#4c3d75"/>`,
        text(x + width / 2, y + BOX_HEIGHT / 2 + 4, text_, "#e9e2f7", FONT, "middle"),
      ].join("\n");
    }
  }
}

function label(node: Node): string {
  switch (node.kind) {
    case "literal":
      return `"${display(node.value)}"`;
    case "dot":
      return "any";
    case "anchor":
      return node.value === "^" ? "start ^" : "end $";
    case "class":
      return classLabel(node.negated, node.items);
    case "empty":
      return "empty";
    default:
      return node.kind;
  }
}

function classLabel(negated: boolean, items: ClassItem[]): string {
  const parts = items.map((item) =>
    item.kind === "shorthand"
      ? `\\${item.name}`
      : item.from === item.to
        ? display(item.from)
        : `${display(item.from)}-${display(item.to)}`,
  );
  return `[${negated ? "^" : ""}${parts.join("")}]`;
}

function display(value: string): string {
  if (value === "\n") return "\\n";
  if (value === "\t") return "\\t";
  return value;
}

function labelWidth(value: string): number {
  return Math.max(38, value.length * 8 + 14);
}

function text(x: number, y: number, value: string, fill: string, size: number, anchor = "start"): string {
  return `<text x="${x}" y="${y}" font-family="ui-monospace, Menlo, monospace" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${escapeXml(value)}</text>`;
}

function line(x1: number, y1: number, x2: number, y2: number, stroke: string): string {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="1.5"/>`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
