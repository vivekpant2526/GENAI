export function makeKey(name) {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

const similarity = (a, b) => 1 - editDistance(a, b) / Math.max(a.length, b.length);

// Returns { match } for one clear result, or { options } when the name is unclear or unknown
export function findByName(name, entities) {
  const key = makeKey(name.replace(/\s*\(\d{4}\)\s*$/, ""));
  if (!key) return { options: [] };

  const exact = entities.filter((entity) => entity.key === key);
  if (exact.length === 1) return { match: exact[0] };

  const words = key.split(" ");
  const partial = entities.filter((entity) => {
    const entityWords = entity.key.split(" ");
    return words.every((word) => entityWords.includes(word));
  });
  if (partial.length === 1) return { match: partial[0] };
  if (partial.length > 1) return { options: partial };

  const close = entities
    .map((entity) => ({ entity, score: similarity(key, entity.key) }))
    .filter(({ score }) => score >= 0.8)
    .sort((x, y) => y.score - x.score);
  if (close.length === 1 || (close.length > 1 && close[0].score > close[1].score)) {
    return { match: close[0].entity };
  }
  return { options: close.map(({ entity }) => entity) };
}
