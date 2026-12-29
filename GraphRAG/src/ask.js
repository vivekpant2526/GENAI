import { z } from "zod";
import { runAgent } from "./agent.js";
import { gemini } from "./clients/gemini.js";
import { findEntities, NoAnswer } from "./entities.js";
import * as graph from "./queries.js";
import { searchByMeaning } from "./search.js";

const questionSchema = z.object({
  standaloneQuestion: z
    .string()
    .describe("The new question, rewritten so it makes sense without the conversation"),
  type: z.enum([
    "movie_facts",
    "person_films",
    "director_other_films",
    "cast_other_directors",
    "similar_movies",
    "connection",
    "description",
    "custom",
    "unclear",
    "other",
  ]),
  movies: z.array(z.string()).describe("Film titles named in the standalone question"),
  people: z.array(z.string()).describe("Full names of actors or directors named in the standalone question"),
});

const router = gemini.withStructuredOutput(questionSchema, { method: "jsonSchema" });

function formatHistory(history) {
  if (history.length === 0) return "(none)";
  return history
    .map(({ question, answer }) => `User: ${question}\nAssistant: ${answer.slice(0, 600)}`)
    .join("\n");
}

function buildRouterPrompt(question, history) {
  return `You prepare questions about Hindi films for a search system.

Step 1: write standaloneQuestion.
- If the new question depends on the conversation ("isme", "uska", "that film", "he", "another one"), replace those words with the actual film or person.
- If it already makes sense alone, copy it unchanged.
- Keep the user's language, script and every condition they gave. Never answer it.

Step 2: classify standaloneQuestion and copy out the names in it.

Types:
- movie_facts: facts about named films (director, cast, date, company, genre, theme, sequel)
- person_films: asks for FILMS of one named person, or FILMS that several named people did together, with no other condition
- director_other_films: other films by the director of a named film
- cast_other_directors: other directors who worked with the actors of a named film
- similar_movies: recommendations like one named film
- connection: how two named people or films are linked
- description: films by plot or topic only, with no names, genres, years, counts or other conditions
- custom: any other question about films, such as films of a genre, new or latest films, counting, ranking, comparing, years, companies, several conditions together, or asking which PEOPLE worked with someone
- unclear: about a film or person that is not named, and the conversation does not show which one
- other: not about films

Rules:
- If a question only partly fits a type, use custom.
- List only names that are in standaloneQuestion.
- Write short forms of people's names in full, for example "SRK" as "Shah Rukh Khan".

Conversation so far:
${formatHistory(history)}

New question: ${question}`;
}

function buildAnswerPrompt(question, facts) {
  return `Answer the question using only the facts below.

Rules:
- Do not add anything from your own knowledge.
- If the facts do not answer the question, say that the film data does not contain the answer.
- Leave out facts that do not fit the question.
- You may use common knowledge only to understand the facts, for example that Karachi is in Pakistan.
- If the user wants something to watch, suggest at most 3 films, or the number they ask for, with a short reason for each.
- If the user asks which films or all films fit a topic, include every film that fits.
- For a connection, give every step of the path in order.
- Reply in the same language and script as the question.
- For recommendations, say what the films share.
- Keep it short and clear, in plain text without markdown.

Question: ${question}

Facts (JSON):
${JSON.stringify(facts, null, 2)}`;
}

function drawPath({ names, links }) {
  return names.slice(1).reduce((text, name, i) => `${text} -[${links[i]}]- ${name}`, names[0]);
}

async function getEvidence(question, { type, movies, people }) {
  if (type === "description") return searchByMeaning(question);

  const foundMovies = await findEntities(movies, ["Movie"]);
  const foundPeople = await findEntities(people, ["Person"]);

  if (type === "person_films") {
    if (foundPeople.length === 0) throw new NoAnswer("Please name an actor or director.");
    const facts = await graph.getPersonFilms(foundPeople.map(({ id }) => id));
    const evidence = facts.flatMap((film) =>
      film.roles.map(({ person, role }) => `${person} -[${role}]-> ${film.title} (${film.year})`)
    );
    return { facts, evidence };
  }

  if (type === "connection") {
    const ends = [...foundPeople, ...foundMovies];
    if (ends.length !== 2 || ends[0].id === ends[1].id) {
      throw new NoAnswer("Please name two different people or films.");
    }
    const facts = await graph.getConnection(ends[0].id, ends[1].id);
    if (facts.length === 0) {
      throw new NoAnswer(`${ends[0].name} and ${ends[1].name} are not connected in this film data.`);
    }
    return { facts, evidence: facts.map(drawPath) };
  }

  if (foundMovies.length === 0) throw new NoAnswer("Please name a film from the data.");
  const [movie] = foundMovies;

  if (type === "movie_facts") {
    const facts = await graph.getMovieFacts(foundMovies.map(({ id }) => id));
    return { facts, evidence: facts.map((film) => `Movie node: ${film.title} (${film.year})`) };
  }

  if (type === "director_other_films") {
    const facts = await graph.getDirectorOtherFilms(movie.id);
    const evidence = facts.map(
      (row) => `${row.film} <-[DIRECTED]- ${row.director} -[DIRECTED]-> ${row.otherFilm}`
    );
    return { facts, evidence };
  }

  if (type === "cast_other_directors") {
    const facts = await graph.getCastOtherDirectors(movie.id);
    const evidence = facts.map(
      (row) =>
        `${row.film} <-[ACTED_IN]- ${row.actor} -[ACTED_IN]-> ${row.otherFilm} <-[DIRECTED]- ${row.director}`
    );
    return { facts, evidence };
  }

  // Only similar_movies is left
  const facts = await graph.getSimilarMovies(movie.id);
  const evidence = facts.map((row) => {
    const shared = [...row.sharedPeople, ...row.sharedGenres, ...row.sharedThemes];
    return `${row.film} -> ${row.title} | score ${row.score} | shares ${[...new Set(shared)].join(", ")}`;
  });
  return { facts, evidence };
}

export async function ask(originalQuestion, history = []) {
  const route = await router.invoke(buildRouterPrompt(originalQuestion, history));
  const question = route.standaloneQuestion.trim() || originalQuestion;

  try {
    if (route.type === "other") {
      throw new NoAnswer("I can only answer questions about the films in this data.");
    }
    if (route.type === "unclear") throw new NoAnswer("Which film or person do you mean?");
    if (route.type === "custom") return { route, ...(await runAgent(question)) };

    const { facts, evidence } = await getEvidence(question, route);
    if (facts.length === 0) {
      // The ready-made query found nothing, so let the tools try before giving up
      const result = await runAgent(question);
      return { route: { ...route, type: `${route.type} -> tools` }, ...result };
    }
    const reply = await gemini.invoke(buildAnswerPrompt(question, facts));
    return { route, answer: reply.text.trim(), evidence };
  } catch (error) {
    if (error instanceof NoAnswer) return { route, answer: error.message, evidence: [] };
    throw error;
  }
}
