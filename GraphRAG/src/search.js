import { embedQuestion } from "./clients/embeddings.js";
import { movieIndex } from "./clients/pinecone.js";
import { NoAnswer } from "./entities.js";
import { getLinkedSequels, getMovieFacts } from "./queries.js";

const MIN_SCORE = 0.6; // unrelated questions scored below this in our tests

export async function searchByMeaning(text) {
  const vector = await embedQuestion(text);
  const { matches } = await movieIndex().query({ vector, topK: 15, includeMetadata: true });
  const good = matches.filter((match) => match.score >= MIN_SCORE);
  if (good.length === 0) throw new NoAnswer("I couldn't find any films matching that description.");

  const ids = good.map((match) => match.id);
  const sequelIds = await getLinkedSequels(ids);
  const facts = await getMovieFacts([...ids, ...sequelIds]);

  const evidence = facts.map((movie) => {
    const match = good.find(({ id }) => id === movie.id);
    return match
      ? `Pinecone match: ${movie.title} (${match.score.toFixed(3)})`
      : `Added by a SEQUEL_TO hop: ${movie.title}`;
  });
  return { facts, evidence };
}
