import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { EMBEDDING_DIMENSION, embedMovies } from "../clients/embeddings.js";
import { INDEX_NAME, movieIndex, pinecone } from "../clients/pinecone.js";

const CHUNKS_PATH = "data/chunks/bollywood_movies_graphrag.chunks.json";
const EXPECTED_MOVIES = 175;
const BATCH_SIZE = 25;
const DELAY_MS = 20000; // 25 films every 20 seconds = 75 a minute, under the limit of 100

async function createIndexIfMissing() {
  const { indexes = [] } = await pinecone.indexes.list();

  if (indexes.some((index) => index.name === INDEX_NAME)) {
    console.log(`Index "${INDEX_NAME}" already exists`);
    return;
  }

  console.log(`Creating index "${INDEX_NAME}"...`);
  await pinecone.indexes.create({
    name: INDEX_NAME,
    schema: {
      fields: {
        _values: { type: "dense_vector", dimension: EMBEDDING_DIMENSION, metric: "cosine" },
      },
    },
    deployment: { deploymentType: "managed", cloud: "aws", region: "us-east-1" },
    waitUntilReady: true,
  });
}

async function waitForAllVectors(index) {
  for (let attempt = 1; attempt <= 12; attempt++) {
    const { totalRecordCount = 0 } = await index.describeIndexStats();
    if (totalRecordCount === EXPECTED_MOVIES) return totalRecordCount;
    if (attempt === 12) return totalRecordCount;
    await sleep(5000);
  }
}

try {
  const { chunks } = JSON.parse(await readFile(CHUNKS_PATH, "utf8"));
  if (chunks.length !== EXPECTED_MOVIES) {
    throw new Error(`Expected ${EXPECTED_MOVIES} chunks, found ${chunks.length}`);
  }

  await createIndexIfMissing();
  const index = movieIndex();

  for (let start = 0; start < chunks.length; start += BATCH_SIZE) {
    const batch = chunks.slice(start, start + BATCH_SIZE);
    const vectors = await embedMovies(batch);

    await index.upsert({
      records: batch.map((chunk, i) => ({
        id: chunk.movieId,
        values: vectors[i],
        metadata: { title: chunk.title, text: chunk.text },
      })),
    });

    const done = start + batch.length;
    console.log(`Saved ${done} of ${chunks.length}`);
    if (done < chunks.length) await sleep(DELAY_MS);
  }

  const total = await waitForAllVectors(index);
  console.log(`Vectors in Pinecone: ${total}`);
  if (total !== EXPECTED_MOVIES) {
    console.log(`Expected ${EXPECTED_MOVIES}. Wait a minute, then check the count in the Pinecone console.`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
}
