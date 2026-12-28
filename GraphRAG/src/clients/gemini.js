import { ChatGoogle } from "@langchain/google";
import { config } from "../config.js";

export const gemini = new ChatGoogle({
  apiKey: config.gemini.apiKey,
  model: config.gemini.model,
});
