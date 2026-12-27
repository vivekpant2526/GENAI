// import "dotenv/config"
// import readlineSync from 'readline-sync';
// import { GoogleGenerativeAIEmbeddings,ChatGoogleGenerativeAI } from '@langchain/google-genai';
// import { Pinecone } from '@pinecone-database/pinecone';
// import { PromptTemplate } from '@langchain/core/prompts';
// import { StringOutputParser } from '@langchain/core/output_parsers';
// import { RunnableSequence } from '@langchain/core/runnables';

// // configuration
// const embeddings = new GoogleGenerativeAIEmbeddings({
//     apiKey: process.env.GEMINI_API_KEY,
//     model: 'gemini-embedding-2',
//     outputDimensionality: 3072,
// });


// const model = new ChatGoogleGenerativeAI({
//     apiKey: process.env.GEMINI_API_KEY,
//     model: 'gemini-3.5-flash-lite',  
//     temperature: 0.3, 
// });

// // configure Pinecone
// const pinecone = new Pinecone();
// const pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME);



// async function chatting(question) {
    

//     // intent model ko introduce: Homework


//     // question ki embedding create karna hai
//     const queryVector = await embeddings.embedQuery(question);  

//     // embeddig aagyi, uske baad usko vectorDB ke andar search karna, top10
//     const searchResults = await pineconeIndex.query({
//     topK: 10,
//     vector: queryVector,
//     includeMetadata: true,
//     });


//     const context = searchResults.matches
//                    .map(match => match.metadata.text)
//                    .join("\n\n---\n\n");


//     // top10+question isko mein llm ko de dunga

//     const promptTemplate = PromptTemplate.fromTemplate(`
// You are a helpful assistant answering questions based on the provided documentation.

// Context from the documentation:
// {context}

// Question: {question}

// Instructions:
// - Answer the question using ONLY the information from the context above
// - If the answer is not in the context, say "I don't have enough information to answer that question."
// - Be concise and clear
// - Use code examples from the context if relevant

// Answer:
//         `);


//         const chain = RunnableSequence.from([
//             promptTemplate,
//             model,
//             new StringOutputParser(),
//         ]);

//         // Step 6: Invoke the chain and get the answer
//         const answer = await chain.invoke({
//             context: context,
//             question: question,
//         }); 
       

//         console.log(answer);


//     // Output create kar dunga
// }


// async function main(){
//    const userProblem = readlineSync.question("Ask me anything--> ");
//    await chatting(userProblem);
//    main();
// }


// main();


import "dotenv/config";
import readlineSync from 'readline-sync';
import { GoogleGenerativeAIEmbeddings, ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { Pinecone } from '@pinecone-database/pinecone';
import { PromptTemplate } from '@langchain/core/prompts';
import { StringOutputParser } from '@langchain/core/output_parsers';
import { RunnableSequence } from '@langchain/core/runnables';

// ---------- configuration 
const embeddings = new GoogleGenerativeAIEmbeddings({
    apiKey: process.env.GEMINI_API_KEY,
    model: 'gemini-embedding-2',
    outputDimensionality: 3072,
});

const model = new ChatGoogleGenerativeAI({
    apiKey: process.env.GEMINI_API_KEY,
    model: 'gemini-3.5-flash-lite',
    temperature: 0.3,
});

const pinecone = new Pinecone();
const pineconeIndex = pinecone.Index(process.env.PINECONE_INDEX_NAME);

const TOP_K = 10;
const MIN_SCORE = 0.5;    // tune this: print match scores for a few questions first
const MAX_HISTORY = 12;   // last 6 question/answer pairs

// ---------- chain 1: query rewriting (turns follow-ups into standalone questions) ----------
const rewritePrompt = PromptTemplate.fromTemplate(`
Given the chat history and a follow-up question, rewrite the follow-up as a
standalone question that can be understood without the history.
If it is already standalone, return it unchanged. Return ONLY the question.

Chat history:
{history}

Follow-up question: {question}

Standalone question:`);

const rewriteChain = RunnableSequence.from([rewritePrompt, model, new StringOutputParser()]);

// ---------- chain 2: answer generation ----------
const answerPrompt = PromptTemplate.fromTemplate(`
You are a helpful assistant answering questions based on the provided documentation.

Context from the documentation:
{context}

Question: {question}

Instructions:
- Answer the question using ONLY the information from the context above
- If the answer is not in the context, say "I don't have enough information to answer that question."
- Be concise and clear
- Mention the page number(s) you used, e.g. (p. 12)

Answer:`);

const answerChain = RunnableSequence.from([answerPrompt, model, new StringOutputParser()]);

// ---------- one question -> one answer ----------
async function chatting(question, history) {
    // 1. Rewrite the question only if there is history to resolve
    let searchQuery = question;
    if (history.length > 0) {
        const historyText = history.map(h => `${h.role}: ${h.text}`).join("\n");
        searchQuery = (await rewriteChain.invoke({ history: historyText, question })).trim();
        console.log(`(searching for: ${searchQuery})`);
    }

    // 2. Embed the (rewritten) question and search Pinecone
    const queryVector = await embeddings.embedQuery(searchQuery);
    const searchResults = await pineconeIndex.query({
        topK: TOP_K,
        vector: queryVector,
        includeMetadata: true,
    });

    // 3. Drop weak matches so irrelevant chunks don't confuse the LLM
    const matches = searchResults.matches.filter(m => (m.score ?? 0) >= MIN_SCORE);
    if (matches.length === 0) {
        return "I don't have enough information to answer that question.";
    }

    // 4. Build context with page numbers so the answer can cite them
    const context = matches
        .map(m => `[Page ${m.metadata["loc.pageNumber"] ?? "?"}]\n${m.metadata.text}`)
        .join("\n\n---\n\n");

    // 5. Generate the answer
    return answerChain.invoke({ context, question: searchQuery });
}

// ---------- chat loop ----------
async function main() {
    const history = [];
    while (true) {
        const question = readlineSync.question("Ask me anything (type 'exit' to quit) --> ");
        if (question.trim().toLowerCase() === 'exit') break;
        if (!question.trim()) continue;

        try {
            const answer = await chatting(question, history);
            console.log(answer, "\n");
            history.push({ role: 'user', text: question }, { role: 'assistant', text: answer });
            if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
        } catch (error) {
            console.error('Something went wrong:', error.message, "\n");
        }
    }
}

main();