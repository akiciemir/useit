export interface Text {
  name: string;
  description: string;
}

const NEIGHBOURS = 25;
const NAME_WEIGHT = 3;
const COMMON = 6;
// Measured on held-out labels: below either value the vote is wrong more often than right.
const MIN_SIMILARITY = 0.15;
const MIN_SHARE = 0.3;

/** A vote among the most similar labelled items, by TF-IDF cosine. Undefined when the vote is not clear. */
export function classifier(examples: (Text & { topics: string[] })[]): (item: Text) => string | undefined {
  const counted = examples.map(countWords);
  const used = new Map<string, number>();
  for (const words of counted) for (const word of words.keys()) used.set(word, (used.get(word) ?? 0) + 1);

  // Words like "the" say nothing about the topic and make up most of the work.
  const common = Math.max(20, examples.length / COMMON);
  const weigh = (words: Map<string, number>): [string, number][] => {
    const weights = [...words].flatMap(([word, count]): [string, number][] => {
      const uses = used.get(word);
      return uses && uses <= common ? [[word, (1 + Math.log(count)) * Math.log(1 + examples.length / uses)]] : [];
    });
    const length = Math.hypot(...weights.map(([, weight]) => weight));
    return weights.map(([word, weight]) => [word, weight / length]);
  };

  const postings = new Map<string, [example: number, weight: number][]>();
  counted.forEach((words, example) => {
    for (const [word, weight] of weigh(words)) {
      const list = postings.get(word);
      if (list) list.push([example, weight]);
      else postings.set(word, [[example, weight]]);
    }
  });

  return (item) => {
    const similar = new Float64Array(examples.length);
    for (const [word, weight] of weigh(countWords(item))) {
      for (const [example, other] of postings.get(word) ?? []) similar[example]! += weight * other;
    }
    const floor = similar.toSorted().at(-NEIGHBOURS) ?? 0;
    const nearest: [example: number, similarity: number][] = [];
    similar.forEach((similarity, example) => {
      if (similarity > 0 && similarity >= floor) nearest.push([example, similarity]);
    });
    nearest.sort((a, b) => b[1] - a[1]).splice(NEIGHBOURS);
    const votes = new Map<string, number>();
    let total = 0;
    for (const [example, similarity] of nearest) {
      total += similarity ** 2;
      for (const topic of examples[example]!.topics) votes.set(topic, (votes.get(topic) ?? 0) + similarity ** 2);
    }
    const [best] = [...votes].sort((a, b) => b[1] - a[1]);
    if (!best || nearest[0]![1] < MIN_SIMILARITY || best[1] / total < MIN_SHARE) return undefined;
    return best[0];
  };
}

function countWords({ name, description }: Text): Map<string, number> {
  const counts = new Map<string, number>();
  for (const [text, weight] of [[name, NAME_WEIGHT], [description, 1]] as const) {
    for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
      const stem = word.length > 4 ? word.replace(/(?:ing|ers?|ed|es|s)$/, "") : word;
      counts.set(stem, (counts.get(stem) ?? 0) + weight);
    }
  }
  return counts;
}
