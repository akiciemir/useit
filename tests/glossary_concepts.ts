import assert from "node:assert/strict";
import { test } from "node:test";
import { concepts, expand, fold } from "../src/glossary/index.ts";

test("dotted and dotless i", () => {
  assert.deepEqual(new Set(["HIZLI", "hızlı", "hizli", "HİZLİ"].map(fold)), new Set(["hizli"]));
});

test("suffixes", () => {
  const cases = {
    "veritabanındaki": "database", testleri: "test", "bileşenlerini": "component",
    "güvenliği": "security", "düzeltir": "fix", componentlerin: "component", SAYFASINI: "page",
  };
  for (const [word, english] of Object.entries(cases)) assert.ok((expand(fold(word)) ?? []).includes(english), word);
  assert.equal(expand("testimony"), undefined);
});

test("english words survive", () => {
  for (const word of ["edit", "ollama", "silent"]) assert.deepEqual(concepts(word), [[word]]);
});

test("repeated suffixes stay fast", () => {
  const start = performance.now();
  assert.equal(expand("test" + "in".repeat(40) + "x"), undefined);
  concepts("a".repeat(2000) + "/" + "a".repeat(1999));
  assert.ok(performance.now() - start < 500);
});

test("concepts", () => {
  assert.deepEqual(concepts("Lütfen bunu yapar mısın?"), []);
  const auth = concepts("kimlik doğrulaması ekle");
  assert.ok(auth.some((group) => group.join() === "authentication,auth"), JSON.stringify(auth));
  assert.deepEqual(concepts("React'ta C# https://x.dev/a/b src/auth.ts"), [["react"], ["csharp", "dotnet"]]);
});
