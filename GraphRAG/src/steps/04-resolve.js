import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { ALIASES } from "../aliases.js";

const EXTRACTED_DIR = "data/extracted";
const OUTPUT_DIR = "data/resolved";
const EXPECTED_MOVIES = 175;
const SIMILARITY_LIMIT = 0.85;

// "R. Madhavan" and "R Madhavan" both become "r madhavan"
function makeKey(name) {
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

function similarity(a, b) {
  return 1 - editDistance(a, b) / Math.max(a.length, b.length);
}

function isPartOf(a, b) {
  const [short, long] = [a.split(" "), b.split(" ")].sort((x, y) => x.length - y.length);
  return short.every((word) => long.includes(word));
}

class Resolver {
  constructor(type) {
    this.type = type;
    this.entities = new Map();
    this.aliases = new Map(
      Object.entries(ALIASES[type]).map(([from, to]) => [makeKey(from), to])
    );
  }

  resolve(name, movieId) {
    const canonicalName = this.aliases.get(makeKey(name)) ?? name;
    const key = makeKey(canonicalName);
    const id = `${this.type}:${key.replaceAll(" ", "-")}`;

    if (!this.entities.has(id)) {
      this.entities.set(id, { id, name: canonicalName, key, variants: new Set(), movies: new Set() });
    }
    const entity = this.entities.get(id);
    entity.variants.add(name);
    entity.movies.add(movieId);
    return id;
  }

  findLookalikes() {
    const all = [...this.entities.values()];
    const pairs = [];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const score = similarity(all[i].key, all[j].key);
        if (score >= SIMILARITY_LIMIT || isPartOf(all[i].key, all[j].key)) {
          pairs.push({
            type: this.type,
            a: all[i].name,
            b: all[j].name,
            score: Number(score.toFixed(2)),
            sharedMovies: [...all[i].movies].filter((id) => all[j].movies.has(id)).length,
          });
        }
      }
    }
    return pairs.sort((x, y) => y.score - x.score);
  }

  toNodes() {
    return [...this.entities.values()].map(({ id, name, variants }) => ({
      id,
      name,
      variants: [...variants],
    }));
  }
}

const files = (await readdir(EXTRACTED_DIR)).filter((name) => /^m\d{3}\.json$/.test(name)).sort();
if (files.length !== EXPECTED_MOVIES) {
  throw new Error(`Expected ${EXPECTED_MOVIES} extracted films, found ${files.length}`);
}
const extracted = await Promise.all(
  files.map(async (file) => JSON.parse(await readFile(`${EXTRACTED_DIR}/${file}`, "utf8")))
);

const people = new Resolver("person");
const companies = new Resolver("company");
const movies = new Map();
const movieIdByKey = new Map();
const edges = new Map();

function addEdge(type, from, to, properties = {}) {
  edges.set(`${type}|${from}|${to}`, { type, from, to, ...properties });
}

for (const movie of extracted) {
  const year = Number(movie.releaseDate.slice(0, 4));
  movies.set(movie.movieId, {
    id: movie.movieId,
    title: movie.title,
    year,
    releaseDate: movie.releaseDate,
    inDataset: true,
  });
  movieIdByKey.set(makeKey(`${movie.title} ${year}`), movie.movieId);
}

for (const movie of extracted) {
  const id = movie.movieId;
  for (const name of movie.directors) addEdge("DIRECTED", people.resolve(name, id), id);
  for (const name of movie.actors) addEdge("ACTED_IN", people.resolve(name, id), id);
  for (const name of movie.companies) addEdge("PRODUCED", companies.resolve(name, id), id);
  for (const name of movie.genres) addEdge("HAS_GENRE", id, name);
  for (const name of movie.themes) addEdge("HAS_THEME", id, name);

  if (movie.sequelTo) {
    const key = makeKey(movie.sequelTo);
    let earlierId = movieIdByKey.get(key);

    if (!earlierId) {
      const match = movie.sequelTo.match(/^(.+) \((\d{4})\)$/);
      if (!match) throw new Error(`Cannot read sequelTo in ${id}: ${movie.sequelTo}`);
      earlierId = `movie:${key.replaceAll(" ", "-")}`;
      movies.set(earlierId, { id: earlierId, title: match[1], year: Number(match[2]), inDataset: false });
      movieIdByKey.set(key, earlierId);
    }
    addEdge("SEQUEL_TO", id, earlierId, { kind: movie.sequelType });
  }
}

const unique = (field) => [...new Set(extracted.flatMap((movie) => movie[field]))].sort();
const graph = {
  nodes: {
    movies: [...movies.values()],
    people: people.toNodes(),
    companies: companies.toNodes(),
    genres: unique("genres"),
    themes: unique("themes"),
  },
  edges: [...edges.values()],
};
const review = [...people.findLookalikes(), ...companies.findLookalikes()];

await mkdir(OUTPUT_DIR, { recursive: true });
await writeFile(`${OUTPUT_DIR}/graph.json`, JSON.stringify(graph, null, 2));
await writeFile(`${OUTPUT_DIR}/review.json`, JSON.stringify(review, null, 2));

const edgeCounts = {};
for (const { type } of graph.edges) edgeCounts[type] = (edgeCounts[type] ?? 0) + 1;

console.log("Nodes:");
console.table(Object.fromEntries(Object.entries(graph.nodes).map(([name, nodes]) => [name, nodes.length])));
console.log("Edges:");
console.table(edgeCounts);

const merged = [...graph.nodes.people, ...graph.nodes.companies].filter((node) => node.variants.length > 1);
console.log(`Merged automatically: ${merged.length}`);
for (const node of merged) console.log(`  ${node.name} <- ${node.variants.join(" | ")}`);

console.log(`\nLookalikes to check yourself: ${review.length}`);
console.table(review);
