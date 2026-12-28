import "dotenv/config";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in your .env file`);
  return value;
}

export const config = {
  gemini: {
    apiKey: required("GEMINI_API_KEY"),
    model: required("GEMINI_MODEL"),
  },
  pinecone: {
    apiKey: required("PINECONE_API_KEY"),
  },
  neo4j: {
    uri: required("NEO4J_URI"),
    username: required("NEO4J_USERNAME"),
    password: required("NEO4J_PASSWORD"),
  },
};