import { expect, test } from "vitest";
import html from "./index.html?raw";
import script from "./main.ts?raw";
import { englishExtra, german } from "./texts";

const inHtml = new Set([...html.matchAll(/data-(?:t|alt|label)="(\w+)"/g)].map((m) => m[1]));
const inScript = new Set([...script.matchAll(/\bt\("(\w+)"\)/g)].map((m) => m[1]));
/** Englischer Inhalt jedes übersetzten Elements, so wie er im HTML steht. */
const english = new Map<string, string>();
for (const [, , key, content] of html.matchAll(/<(\w+)\b[^>]*\bdata-t="(\w+)"[^>]*>([\s\S]*?)<\/\1>/g)) {
  if (!english.has(key)) english.set(key, content);
}

test("jeder Text der Seite ist auf Deutsch vorhanden und keiner ist überflüssig", () => {
  const needed = new Set([...inHtml, ...inScript, ...Object.keys(englishExtra)]);
  expect([...needed].filter((key) => !german[key])).toEqual([]);
  expect(Object.keys(german).filter((key) => !needed.has(key))).toEqual([]);
});

test("Texte, die nicht als Elementinhalt im HTML stehen, gibt es auch auf Englisch", () => {
  const attributes = [...html.matchAll(/data-(?:alt|label)="(\w+)"/g)].map((m) => m[1]);
  expect([...inScript, ...attributes].filter((key) => !english.has(key) && !englishExtra[key])).toEqual([]);
});

test("jedes übersetzte Element wird beim Auslesen gefunden", () => {
  const keys = new Set([...html.matchAll(/data-t="(\w+)"/g)].map((m) => m[1]));
  expect([...keys].filter((key) => !english.has(key))).toEqual([]);
});

/** Was in beiden Sprachen gleich sein muss: Code, Linkziele und Zahlen. */
function fixedParts(text: string) {
  const plain = text
    .replace(/&#8288;|\u2060/g, "")
    .replace(/&amp;/g, "&")
    .replace(/<wbr\s*\/?>/g, "");
  return {
    code: [...plain.matchAll(/<code>(.*?)<\/code>/g)].map((m) => m[1]).sort(),
    links: [...plain.matchAll(/href="([^"]*)"/g)].map((m) => m[1]).sort(),
    tags: [...plain.matchAll(/<\/?(\w+)/g)].map((m) => m[1]).sort(),
    // 1,000 und 1.000 sind dieselbe Zahl.
    numbers: [...plain.replace(/<[^>]*>/g, " ").matchAll(/\d[\d.,]*\d|\d/g)].map((m) => m[0].replace(/[.,]/g, "")).sort(),
  };
}

test("Code, Links und Zahlen stimmen in beiden Sprachen überein", () => {
  const different = [...english]
    .filter(([key, text]) => JSON.stringify(fixedParts(text)) !== JSON.stringify(fixedParts(german[key])))
    .map(([key, text]) => ({ key, english: fixedParts(text), german: fixedParts(german[key]) }));
  expect(different).toEqual([]);
});

test("kein deutscher Text enthält unerwartetes HTML", () => {
  const allowed = /^(code|b|a)$/;
  const odd = Object.entries(german).filter(([, text]) =>
    [...text.matchAll(/<\/?(\w+)/g)].some((m) => !allowed.test(m[1])),
  );
  expect(odd.map(([key]) => key)).toEqual([]);
});
