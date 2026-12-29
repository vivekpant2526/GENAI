import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { config } from "../config.js";

export const EMBEDDING_DIMENSION = 3072;

const embeddings = new GoogleGenerativeAIEmbeddings({
  apiKey: config.gemini.apiKey,
  model: "gemini-embedding-2",
});

function checkVector(vector) {
  if (vector?.length !== EMBEDDING_DIMENSION) {
    throw new Error(`Expected ${EMBEDDING_DIMENSION} numbers from Gemini, got ${vector?.length ?? 0}`);
  }
  return vector;
}

export async function embedMovies(chunks) {
  const texts = chunks.map((chunk) => `title: ${chunk.title} | text: ${chunk.text}`);
  const vectors = await embeddings.embedDocuments(texts);
  if (vectors.length !== chunks.length) {
    throw new Error(`Sent ${chunks.length} films, got ${vectors.length} vectors`);
  }
  return vectors.map(checkVector);
}

export async function embedQuestion(question) {
  return checkVector(await embeddings.embedQuery(`task: search result | query: ${question}`));
}
