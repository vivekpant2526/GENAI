import { embedQuestion } from "../clients/embeddings.js";
import { movieIndex } from "../clients/pinecone.js";

const question = process.argv.slice(2).join(" ").trim();

try {
  if (!question) {
    throw new Error('Add a question, for example: node src/steps/07b-search.js "films about secret agents"');
  }

  const vector = await embedQuestion(question);
  const { matches } = await movieIndex().query({ vector, topK: 5, includeMetadata: true });

  console.log(`Question: ${question}`);
  console.table(
    matches.map((match) => ({
      movieId: match.id,
      title: match.metadata.title,
      score: Number(match.score.toFixed(3)),
    }))
  );
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  process.exitCode = 1;
}
