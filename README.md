# GENAI

This repository contains three independent JavaScript projects. Each project has its own `package.json`; install dependencies from that project's folder.

## Projects

- [Agentic AI](<./Agentic AI/>) — Gemini agent with weather, crypto-price, and web-search tools. See its [README](<./Agentic AI/README.md>).
- [ChatBot](./ChatBot/) — interactive Gemini chatbot.
- [RAGS](./RAGS/) — PDF question-answering project using Gemini embeddings and Pinecone.

## Getting started

Create each project's `.env` file locally with the API keys it needs. Credentials and local dependency folders are excluded from Git.

### Agentic AI

```powershell
Set-Location "Agentic AI"
npm install
node --env-file=.env index.js
```

### ChatBot

```powershell
Set-Location ChatBot
npm install
npm start
```

### RAGS

Set `GEMINI_API_KEY`, `PINECONE_API_KEY`, and `PINECONE_INDEX_NAME` in `RAGS/.env`, then run:

```powershell
Set-Location RAGS
npm install
node createIndex.js
node index.js
node query.js
```
