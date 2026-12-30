import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { readGroups } from "../src/categories/index.ts";
import { UNSURE } from "../src/categories/sync.ts";
import { ROOT } from "./helpers.ts";

test("category data is consistent", () => {
  const groups = readGroups();
  const topics = groups.flatMap((group) => group.topics.map((topic) => topic.id));
  const ids = [...groups.map((group) => group.id), ...topics];
  assert.equal(new Set(ids).size, ids.length, "an id is used twice");
  assert.ok(topics.includes(UNSURE));
  for (const group of groups) {
    for (const entry of [group, ...group.topics]) assert.ok(entry.en && entry.tr, `${entry.id} has no name`);
    for (const topic of group.topics) {
      assert.match(topic.id, new RegExp(`^${group.id}/[a-z0-9-]+$`));
      assert.ok(topic.covers, topic.id);
    }
  }

  const text = readFileSync(join(ROOT, "catalog", "labels.json"), "utf8");
  const labels = Object.entries(JSON.parse(text) as Record<string, string[]>);
  // JSON.parse keeps the last of two equal keys, so a repeated id shows only in the line count.
  assert.equal(text.match(/^\s*"[^"]+":/gm)?.length, labels.length, "one id per line, each id once");
  const unused = new Set(topics);
  for (const [id, list] of labels) {
    assert.ok(!id.startsWith("installed/"), id);
    assert.ok(list.length === new Set(list).size && (list.length === 1 || list.length === 2), id);
    for (const topic of list) {
      assert.ok(topics.includes(topic), `${id}: ${topic}`);
      unused.delete(topic);
    }
  }
  assert.deepEqual([...unused], [], "topics without a label");
});
