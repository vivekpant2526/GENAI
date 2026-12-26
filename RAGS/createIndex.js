import 'dotenv/config';
import { Pinecone } from '@pinecone-database/pinecone';

const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const indexName = process.env.PINECONE_INDEX_NAME;
const dimension = 3072;

async function createIndex() {
  if (!indexName) {
    throw new Error('PINECONE_INDEX_NAME must be set in the .env file.');
  }

  const existingIndex = (await pinecone.listIndexes()).indexes?.find(
    (index) => index.name === indexName,
  );

  if (existingIndex) {
    if (existingIndex.dimension !== dimension) {
      throw new Error(
        `Pinecone index "${indexName}" has dimension ${existingIndex.dimension}; expected ${dimension}.`,
      );
    }
    console.log(`Pinecone index "${indexName}" already exists with dimension ${dimension}.`);
    return;
  }

  console.log(`Creating Pinecone index "${indexName}"...`);
  await pinecone.createIndex({
    name: indexName,
    dimension,
    metric: 'cosine',
    spec: {
      serverless: {
        cloud: 'aws',
        region: 'us-east-1',
      },
    },
    waitUntilReady: true,
  });

  console.log(`Index "${indexName}" created and ready.`);
}

createIndex().catch((error) => {
  console.error('Failed to ensure Pinecone index:', error);
  process.exitCode = 1;
});