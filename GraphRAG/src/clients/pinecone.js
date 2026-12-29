import { Pinecone } from "@pinecone-database/pinecone";
import { config } from "../config.js";

export const INDEX_NAME = "bollywood-movies";

export const pinecone = new Pinecone({ apiKey: config.pinecone.apiKey });
export const movieIndex = () => pinecone.index({ name: INDEX_NAME });
