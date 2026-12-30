import assert from "node:assert/strict";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { classifier } from "../src/categories/classify.ts";
import { DatabaseSync } from "../src/sqlite.ts";
import { appCopy, defer, makeItem, tempHome, write } from "./helpers.ts";

type Store = typeof import("../src/store/index.ts");
type Sync = typeof import("../src/categories/sync.ts");
type Categories = typeof import("../src/categories/index.ts");

const topic = (id: string, en: string, tr: string) => ({ id, en, tr, covers: en });
const GROUPS = [
  { id: "food", en: "Food", tr: "Yemek", topics: [topic("food/baking", "Baking", "Fırıncılık"), topic("food/drinks", "Drinks", "İçecekler")] },
  { id: "animals", en: "Animals", tr: "Hayvanlar", topics: [topic("animals/cats", "Cats", "Kediler")] },
  { id: "other", en: "Other", tr: "Diğer", topics: [topic("other/general", "General", "Genel")] },
];
const LABELS = {
  "o/r/bread": ["food/baking"], "o/r/cake": ["food/baking", "food/drinks"], "o/r/kitten": ["animals/cats"],
  "o/r/lost": ["no/such"], "gone/x/sourdough-starter": ["food/baking"],
};

async function setup(t: TestContext) {
  const tmp = tempHome(t);
  const app = appCopy(tmp);
  const label = (labels: object) => write(app.root, "catalog/labels.json", JSON.stringify(labels));
  write(app.root, "catalog/categories.json", JSON.stringify({ groups: GROUPS }));
  label(LABELS);
  const store = await app.load<Store>("store/index.ts");
  const { syncCategories } = await app.load<Sync>("categories/sync.ts");
  const categories = await app.load<Categories>("categories/index.ts");
  const open = () => {
    const conn = store.connect();
    defer(t, () => conn.close());
    return conn;
  };
  return { tmp, store, label, syncCategories, open, ...categories };
}

const items = [
  makeItem("bread", "Knead flour dough and bake a loaf in the oven"),
  makeItem("cake", "Bake flour, sugar and butter in the oven"),
  makeItem("kitten", "Feed and groom a purring kitten"),
];

test("labels, guesses and unsure items", async (t) => {
  const { store, syncCategories, open, topicsOf, countCategories } = await setup(t);
  const conn = open();
  store.upsert(conn, [
    ...items,
    makeItem("baguette", "Bake a loaf from flour dough", { origin: "installed", id: "installed/baguette" }),
    makeItem("sourdough", "", { origin: "installed", id: "installed/sourdough" }),
    makeItem("lost", "Quantum chromodynamics"),
    makeItem("hidden", "Bake dough", { risk: "blocked" }),
  ]);
  syncCategories(conn);
  const topics = Object.fromEntries(["o/r/cake", "installed/baguette", "installed/sourdough", "o/r/lost"].map((id) => [id, topicsOf(conn, id)]));
  assert.deepEqual(topics, {
    "o/r/cake": "food/baking, food/drinks", "installed/baguette": "food/baking",
    "installed/sourdough": "food/baking", "o/r/lost": "other/general",
  });
  const counts = countCategories(conn);
  assert.deepEqual([counts.get("food"), counts.get("food/baking"), counts.get("food/drinks")], [4, 4, 1]);
});

test("categories follow changed items and labels", async (t) => {
  const { store, label, syncCategories, open, topicsOf } = await setup(t);
  const conn = open();
  const pet = (description: string) => store.upsert(conn, [...items, makeItem("pet", description)]);
  pet("Bake a loaf from flour dough");
  syncCategories(conn);
  assert.equal(topicsOf(conn, "o/r/pet"), "food/baking");
  pet("Groom a purring kitten");
  assert.equal(topicsOf(conn, "o/r/pet"), "");
  syncCategories(conn);
  assert.equal(topicsOf(conn, "o/r/pet"), "animals/cats");
  label({ ...LABELS, "o/r/pet": ["food/drinks"] });
  syncCategories(conn);
  assert.equal(topicsOf(conn, "o/r/pet"), "food/drinks");
  store.prune(conn, "downloaded", []);
  assert.equal(conn.prepare("SELECT count(*) AS n FROM item_topics").get()?.["n"], 0);
});

test("a version 1 catalog gets categories and still serves older processes", async (t) => {
  const { tmp, store, syncCategories, open, topicsOf } = await setup(t);
  const fresh = store.connect();
  store.upsert(fresh, items);
  fresh.exec("DROP TRIGGER item_topics_ad; DROP TRIGGER item_topics_au; DROP TABLE item_topics; DROP TABLE topic_source; PRAGMA user_version = 1");
  fresh.close();
  // Opened before the migration and used after it, as an open session does.
  const old = new DatabaseSync(join(tmp, "home", "catalog.db"));
  defer(t, () => old.close());
  assert.equal(store.search(old, "kitten").length, 1);
  const conn = open();
  syncCategories(conn);
  assert.equal(topicsOf(conn, "o/r/kitten"), "animals/cats");
  assert.equal(store.search(old, "kitten")[0]?.[0].id, "o/r/kitten");
  store.upsert(old, [makeItem("tea", "Brew tea")]);
  old.exec("DELETE FROM items WHERE id = 'o/r/kitten'");
  assert.equal(topicsOf(conn, "o/r/kitten"), "");
});

test("search inside a category", async (t) => {
  const { store, label, syncCategories, open } = await setup(t);
  const conn = open();
  // More matches outside the category than the search looks at.
  const others = Array.from({ length: 300 }, (_, i) => makeItem(`oven${i}`, `Oven number ${i} for quantum metal`));
  label({ ...LABELS, ...Object.fromEntries(others.map(({ id }) => [id, ["other/general"]])) });
  store.upsert(conn, [...others, ...items]);
  syncCategories(conn);
  const names = (category?: string) => store.search(conn, "oven", 8, undefined, category).map(([item]) => item.name).sort();
  assert.ok(names().every((name) => name.startsWith("oven")));
  assert.deepEqual(names("food"), ["bread", "cake"]);
  assert.deepEqual(names("food/drinks"), ["cake"]);
  assert.deepEqual(names("animals"), []);
});

test("unknown categories name near ones", async (t) => {
  const { findGroup } = await setup(t);
  assert.equal(findGroup("food/baking").id, "food");
  for (const [typed, near] of [["bakign", "food/baking"], ["animal", "animals"], ["yemek", "food"], ["ICECEK", "food/drinks"]] as const) {
    assert.throws(() => findGroup(typed), (error: Error) => error.message.includes(`Did you mean ${near}`), typed);
  }
  assert.throws(() => findGroup("zzz"), { name: "UnknownCategory", message: /^(?!.*mean).*useit categories/ });
});

test("no labels, no guess", () => {
  assert.equal(classifier([])({ name: "bread", description: "Bake" }), undefined);
});
