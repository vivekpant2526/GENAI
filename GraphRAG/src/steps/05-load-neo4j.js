import { readFile } from "node:fs/promises";
import { driver } from "../clients/neo4j.js";

const GRAPH_PATH = "data/resolved/graph.json";
const CHUNKS_PATH = "data/chunks/bollywood_movies_graphrag.chunks.json";

// type: [label of the "from" node, its key, label of the "to" node, its key]
const EDGE_SHAPES = {
  DIRECTED: ["Person", "id", "Movie", "id"],
  ACTED_IN: ["Person", "id", "Movie", "id"],
  PRODUCED: ["Company", "id", "Movie", "id"],
  HAS_GENRE: ["Movie", "id", "Genre", "name"],
  HAS_THEME: ["Movie", "id", "Theme", "name"],
  SEQUEL_TO: ["Movie", "id", "Movie", "id"],
};

async function run(query, params = {}) {
  const { records } = await driver.executeQuery(query, params);
  return records.map((record) => record.toObject());
}

async function createConstraints() {
  const keys = { Movie: "id", Person: "id", Company: "id", Genre: "name", Theme: "name" };
  for (const [label, key] of Object.entries(keys)) {
    await run(
      `CREATE CONSTRAINT ${label.toLowerCase()}_${key} IF NOT EXISTS
       FOR (n:${label}) REQUIRE n.${key} IS UNIQUE`
    );
  }
}

async function loadNodes(nodes, textById) {
  const movies = nodes.movies.map((movie) => ({
    ...movie,
    releaseDate: movie.releaseDate ?? null,
    text: textById.get(movie.id) ?? null,
  }));

  await run(
    `UNWIND $rows AS row
     MERGE (m:Movie {id: row.id})
     SET m.title = row.title,
         m.year = toInteger(row.year),
         m.releaseDate = date(row.releaseDate),
         m.inDataset = row.inDataset,
         m.text = row.text`,
    { rows: movies }
  );

  for (const [label, rows] of [["Person", nodes.people], ["Company", nodes.companies]]) {
    await run(
      `UNWIND $rows AS row
       MERGE (n:${label} {id: row.id})
       SET n.name = row.name, n.variants = row.variants`,
      { rows }
    );
  }

  for (const [label, names] of [["Genre", nodes.genres], ["Theme", nodes.themes]]) {
    await run(`UNWIND $names AS name MERGE (:${label} {name: name})`, { names });
  }
}

async function loadEdges(edges) {
  for (const [type, [fromLabel, fromKey, toLabel, toKey]] of Object.entries(EDGE_SHAPES)) {
    const rows = edges
      .filter((edge) => edge.type === type)
      .map(({ from, to, kind }) => ({ from, to, properties: kind ? { kind } : {} }));

    await run(
      `UNWIND $rows AS row
       MATCH (a:${fromLabel} {${fromKey}: row.from})
       MATCH (b:${toLabel} {${toKey}: row.to})
       MERGE (a)-[r:${type}]->(b)
       SET r += row.properties`,
      { rows }
    );
  }
}

async function checkCounts(graph) {
  const expected = {
    Movie: graph.nodes.movies.length,
    Person: graph.nodes.people.length,
    Company: graph.nodes.companies.length,
    Genre: graph.nodes.genres.length,
    Theme: graph.nodes.themes.length,
  };
  for (const { type } of graph.edges) expected[type] = (expected[type] ?? 0) + 1;

  const table = {};
  let allMatch = true;
  for (const [name, count] of Object.entries(expected)) {
    const query = name in EDGE_SHAPES
      ? `MATCH ()-[r:${name}]->() RETURN count(r) AS total`
      : `MATCH (n:${name}) RETURN count(n) AS total`;
    const [{ total }] = await run(query);
    table[name] = { expected: count, inNeo4j: total, ok: total === count };
    if (total !== count) allMatch = false;
  }
  console.table(table);
  return allMatch;
}

try {
  const graph = JSON.parse(await readFile(GRAPH_PATH, "utf8"));
  const { chunks } = JSON.parse(await readFile(CHUNKS_PATH, "utf8"));
  const textById = new Map(chunks.map((chunk) => [chunk.movieId, chunk.text]));

  await driver.verifyConnectivity();
  console.log("Connected to Neo4j");

  await createConstraints();
  await loadNodes(graph.nodes, textById);
  await loadEdges(graph.edges);
  console.log("Graph loaded. Checking counts:");

  if (await checkCounts(graph)) {
    console.log("All counts match.");
  } else {
    console.log("Some counts differ. The database may hold other or older data.");
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
} finally {
  await driver.close();
}
