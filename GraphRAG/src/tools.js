import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { findEntities, findEntity } from "./entities.js";
import * as graph from "./queries.js";
import { GENRES, THEMES } from "./schema.js";
import { searchByMeaning } from "./search.js";

const MAX_ROWS = 40;

const filterFields = {
  actors: z.array(z.string()).optional().describe("Every listed person must have acted in the film"),
  directors: z.array(z.string()).optional().describe("Every listed person must have directed the film"),
  companies: z.array(z.string()).optional().describe("Production companies"),
  genres: z.array(z.enum(GENRES)).optional(),
  themes: z.array(z.enum(THEMES)).optional(),
  yearFrom: z.number().int().optional().describe("Earliest release year"),
  yearTo: z.number().int().optional().describe("Latest release year"),
};

async function toFilters(input) {
  const ids = async (names, kind) => (await findEntities(names ?? [], [kind])).map(({ id }) => id);
  return {
    actorIds: await ids(input.actors, "Person"),
    directorIds: await ids(input.directors, "Person"),
    companyIds: await ids(input.companies, "Company"),
    genres: input.genres ?? [],
    themes: input.themes ?? [],
    yearFrom: input.yearFrom ?? null,
    yearTo: input.yearTo ?? null,
  };
}

// "total" is counted by our code, so Gemini never has to count a long list
const pack = (rows) => JSON.stringify({ total: rows.length, shown: rows.slice(0, MAX_ROWS) });

export const tools = [
  tool(async (input) => pack(await graph.findMovies(await toFilters(input))), {
    name: "find_movies",
    description: "List films that match ALL the given filters. 'total' is the exact number of films.",
    schema: z.object(filterFields),
  }),

  tool(
    async ({ groupBy, ...input }) => pack(await graph.countMovies(groupBy, await toFilters(input))),
    {
      name: "count_movies",
      description:
        "Count films in each group, largest first, after applying filters. Use for 'which has the most' questions.",
      schema: z.object({
        groupBy: z.enum(["year", "genre", "theme", "actor", "director", "company"]),
        ...filterFields,
      }),
    }
  ),

  tool(
    async ({ titles }) => {
      const movies = await findEntities(titles, ["Movie"]);
      return pack(await graph.getMovieFacts(movies.map(({ id }) => id)));
    },
    {
      name: "get_movie_facts",
      description: "Get cast, directors, date, companies, genres, themes, sequels and plot of named films.",
      schema: z.object({ titles: z.array(z.string()).min(1) }),
    }
  ),

  tool(
    async ({ person }) => pack(await graph.getCoworkers((await findEntity(person, ["Person"])).id)),
    {
      name: "get_coworkers",
      description: "List everyone who worked on a film with this person, with the number of shared films.",
      schema: z.object({ person: z.string() }),
    }
  ),

  tool(
    async ({ first, second }) => {
      const a = await findEntity(first, ["Person"]);
      const b = await findEntity(second, ["Person"]);
      return pack(await graph.getCommonCoworkers(a.id, b.id));
    },
    {
      name: "find_common_coworkers",
      description:
        "Find every person who has worked with BOTH named people, in the same film or in different films.",
      schema: z.object({ first: z.string(), second: z.string() }),
    }
  ),

  tool(
    async ({ from, to }) => {
      const a = await findEntity(from, ["Person", "Movie"]);
      const b = await findEntity(to, ["Person", "Movie"]);
      if (a.id === b.id) return "Both names are the same person or film.";
      const paths = await graph.getConnection(a.id, b.id);
      return paths.length ? pack(paths) : "No connection exists in this film data.";
    },
    {
      name: "find_connection",
      description: "Find the shortest path between two people or films through shared films.",
      schema: z.object({ from: z.string(), to: z.string() }),
    }
  ),

  tool(
    async ({ description }) => {
      if (description.trim().split(/\s+/).length < 2) {
        return "Too vague. Describe the plot or topic in at least 2 words.";
      }
      return pack((await searchByMeaning(description)).facts);
    },
    {
      name: "search_by_description",
      description: "Find films by plot or topic when no filter fits. Results may include poor matches.",
      schema: z.object({ description: z.string() }),
    }
  ),
];
