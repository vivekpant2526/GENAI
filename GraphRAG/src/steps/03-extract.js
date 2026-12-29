import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { gemini } from "../clients/gemini.js";
import { movieSchema } from "../schema.js";

const CHUNKS_PATH = "data/chunks/bollywood_movies_graphrag.chunks.json";
const OUTPUT_DIR = "data/extracted";
const DELAY_MS = 5000; // 12 calls a minute, under the limit of 15
const MAX_FAILURES_IN_A_ROW = 3;

const limit = Number(process.argv[2] ?? 10);
if (!Number.isInteger(limit) || limit < 1) {
  throw new Error("Give a whole number of films, for example: node src/steps/03-extract.js 10");
}

const extractor = gemini.withStructuredOutput(movieSchema, { method: "jsonSchema" });

function buildPrompt(text) {
  return `Extract the film's details from the text below.

Rules:
- Use only facts stated in the text. Do not add anything from your own knowledge.
- Copy names exactly as written.
- Character names and real people in the plot are not actors.
- A full stop that ends a sentence is not part of a name.
- Themes: list only those named in the sentence starting "The main theme" or "The story deals with". Do not infer themes from the plot or genre.

Text:
${text}`;
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

const { chunks } = JSON.parse(await readFile(CHUNKS_PATH, "utf8"));
await mkdir(OUTPUT_DIR, { recursive: true });

let saved = 0;
let skipped = 0;
let failed = 0;
let failuresInARow = 0;

for (const chunk of chunks.slice(0, limit)) {
  const outputPath = `${OUTPUT_DIR}/${chunk.movieId}.json`;

  if (await exists(outputPath)) {
    skipped += 1;
    continue;
  }

  try {
    const reply = await extractor.invoke(buildPrompt(chunk.text));
    const movie = movieSchema.parse(reply);
    await writeFile(outputPath, JSON.stringify({ movieId: chunk.movieId, ...movie }, null, 2));
    console.log(`OK    ${chunk.movieId} ${chunk.title}`);
    saved += 1;
    failuresInARow = 0;
  } catch (error) {
    console.log(`FAIL  ${chunk.movieId} ${chunk.title}: ${error.message.slice(0, 200)}`);
    failed += 1;
    failuresInARow += 1;
    if (failuresInARow === MAX_FAILURES_IN_A_ROW) {
      console.log("Stopping: 3 failures in a row. Fix the problem, then run again.");
      break;
    }
  }

  await sleep(DELAY_MS);
}

console.log(`\nSaved: ${saved}, already done: ${skipped}, failed: ${failed}`);
if (failed > 0) process.exitCode = 1;
