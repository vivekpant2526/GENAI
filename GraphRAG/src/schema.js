import { z } from "zod";

export const GENRES = [
  "Action", "Adventure", "Biographical", "Comedy", "Crime", "Drama",
  "Fantasy", "Historical", "Horror", "Legal", "Musical", "Mystery",
  "Romance", "Science Fiction", "Sports", "Spy", "Thriller", "War",
];

export const THEMES = [
  "Ambition", "Corruption", "Crime", "Deception", "Espionage", "Family",
  "Friendship", "Grief", "History", "Identity", "Justice", "Love",
  "Marriage", "Obsession", "Patriotism", "Revenge", "Social Change",
  "Sports", "Supernatural", "Survival", "War",
];

export const movieSchema = z.object({
  title: z.string().describe("Film title exactly as written"),
  releaseDate: z.string().describe("Release date as YYYY-MM-DD"),
  directors: z.array(z.string()).describe("Full names of the directors"),
  actors: z.array(z.string()).describe("Full names of real actors, never character names"),
  companies: z.array(z.string()).describe("Production companies"),
  genres: z.array(z.enum(GENRES)),
  themes: z.array(z.enum(THEMES)),
  sequelType: z.enum(["none", "sequel", "spiritual_sequel"]),
  sequelTo: z.string().describe("Earlier film with its year, like 'Border (1997)'. Empty string if none"),
});