import "dotenv/config";
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { Pinecone } from '@pinecone-database/pinecone';
import { PineconeStore } from '@langchain/pinecone';


async function indexing() {
    
    // pdf file ko load kariye
    const PDF_PATH = './BPL.pdf';
    const pdfLoader = new PDFLoader(PDF_PATH);
    const rawDocs = await pdfLoader.load();

    
    //  chunking create karna
    
    const textSplitter = new RecursiveCharacterTextSplitter({
        chunkSize: 1000,
        chunkOverlap: 200,
    });
    const chunkedDocs = await textSplitter.splitDocuments(rawDocs);

    // console.log(chunkedDocs.length); 266 chunk --> vector

    // embeding create karni hai
    // configure kar diya hai
    const embeddings = new GoogleGenerativeAIEmbeddings({
        apiKey: process.env.GEMINI_API_KEY,
        model: 'gemini-embedding-2',
        outputDimensionality: 3072,
    });

    // configure pinecone

    const pinecone = new Pinecone();
    const pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME);
    const vectorStore = new PineconeStore(embeddings, {
        pineconeIndex,
        maxConcurrency: 5,
    });

    const embeddingBatchSize = 5;
    for (let offset = 0; offset < chunkedDocs.length; offset += embeddingBatchSize) {
        const documents = chunkedDocs.slice(offset, offset + embeddingBatchSize);
        const vectors = await Promise.all(
            documents.map((document) => embeddings.embedQuery(document.pageContent)),
        );

        vectors.forEach((vector, index) => {
            if (vector.length !== 3072) {
                throw new Error(
                    `Gemini returned ${vector.length} dimensions for document ${offset + index + 1}; expected 3072.`,
                );
            }
        });

        await vectorStore.addVectors(vectors, documents);
    }

    console.log(`Indexed ${chunkedDocs.length} document chunks.`);
}

indexing().catch((error) => {
    console.error('Failed to index PDF documents:', error);
    process.exitCode = 1;
});