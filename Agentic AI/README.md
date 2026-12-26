# 🤖 Agentic AI with Gemini SDK (JavaScript)

A terminal-based AI agent built with the **Google Gemini SDK** (`@google/genai`) using the **Interactions API**.
The agent can:

- 🌦️ Get **live weather** for any city (WeatherAPI)
- 🪙 Get **live crypto prices** in INR (CoinGecko)
- 🔍 **Search the web** for news and current info (Tavily)
- 🧠 **Remember** earlier questions in the conversation

---

## 📚 Table of Contents

1. [What is an AI Agent?](#-what-is-an-ai-agent)
2. [How Function Calling Works](#-how-function-calling-works)
3. [Gemini SDK & Interactions API](#-gemini-sdk--interactions-api)
4. [Web Search with Tavily](#-web-search-with-tavily)
5. [Project Setup](#-project-setup)
6. [Full Code](#-full-code)
7. [Code Explained](#-code-explained)
8. [Full Flow Example](#-full-flow-example)
9. [Common Errors](#-common-errors)
10. [Things to Try](#-things-to-try)
11. [Next Steps](#-next-steps)

---

## 🧠 What is an AI Agent?

A normal LLM call is simple:

```
prompt in  →  text out
```

An **agent** adds two things: **tools** and a **loop**.

```
User asks → LLM decides → Your code runs tool → LLM reads result → Final answer
                 ↑                                      │
                 └──────── repeat if needed ────────────┘
```

### 🧠 LLM = Brain, ✋ Your Code = Hands

| LLM (brain) | Your code (hands) |
|---|---|
| Reads the question | Runs the actual functions |
| Decides which tool to use | Calls external APIs |
| Fills in the arguments | Sends results back to the LLM |
| Writes the final answer | Controls what is allowed |

To the user, it **looks** like the AI used the internet. In reality, **your code** did the work and the LLM just decided what to do and explained the result.

---

## 🔧 How Function Calling Works

### ⚠️ Key idea: the LLM never runs your code

The LLM can only output text. When it "uses a tool", it actually sends back a request like:

```json
{ "name": "getWeather", "arguments": { "city": "Delhi" } }
```

Then **your code**:

1. Sees the request
2. Runs `getWeather({ city: "Delhi" })`
3. Sends the result back to the LLM
4. The LLM writes a human-friendly answer

### Two parts of every tool

| Part | What it is | Who sees it |
|---|---|---|
| **Function** | The real JS code that calls an API | Only your program |
| **Declaration** | Name + description + parameters (the "menu card") | The LLM |

The LLM **never sees your function code**, only the declaration.
👉 **Good descriptions = good tool use.**

### Validation moves into the description

Since the LLM fills in the arguments, you guide it through the description.
Example: the crypto tool says *"use 'bitcoin', not 'BTC'"*, so when a user asks "what's BTC at?", the LLM automatically sends `bitcoin`.

### Why always return errors (never crash)

If a tool fails, it **returns** `{ error: "..." }` instead of throwing.
The LLM sees the error and can **retry** (e.g. with a different coin id) or **tell the user** what went wrong.

---

## 💎 Gemini SDK & Interactions API

### The SDK

`@google/genai` is Google's official JavaScript SDK for Gemini.

```js
import { GoogleGenAI } from "@google/genai";
const ai = new GoogleGenAI({}); // reads GEMINI_API_KEY from env
```

### Interactions API (stores history on Google's servers)

Instead of keeping the whole chat history yourself, the **Interactions API** stores it on the server.
Each reply has an `id`. To continue the conversation, pass that id as `previous_interaction_id`.

```js
const interaction = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: "What's the weather in Delhi?",
  tools: [weatherFunction],
  previous_interaction_id: lastId, // optional: continue an earlier conversation
});
```

### What comes back

`interaction.steps` is a list of everything the model produced. Important step types:

| Step type | Meaning |
|---|---|
| `function_call` | The model wants your code to run a tool (`name`, `arguments`, `id`) |
| `model_output` | The model's text answer |
| `thought` | A short summary of the model's thinking (sometimes) |

`interaction.output_text` gives the final text answer directly.

### Sending tool results back

```js
{
  type: "function_result",
  name: "getWeather",
  call_id: "abc123",          // links the result to the request
  result: [{ type: "text", text: JSON.stringify(output) }],
}
```

`call_id` matters when several tools run at once, because it tells Gemini which result belongs to which request.

### Declaration format (current docs)

```js
{
  type: "function",
  name: "getWeather",
  description: "What the tool does and when to use it",
  parameters: {
    type: "object",
    properties: {
      city: { type: "string", description: "What to put here" },
    },
    required: ["city"],
  },
}
```

- `type: "function"` at the top
- Types are plain strings (`"object"`, `"string"`), so no `Type` import is needed
- Pass declarations directly in `tools: [...]`

### Model

This project uses **`gemini-3.5-flash-lite`**, a fast, cheap model that supports function calling.

---

## 🔍 Web Search with Tavily

### Why not Gemini's built-in Google Search?

Gemini has a built-in tool `{ type: "google_search" }`, but **it's not available on the free tier**.
Adding it on a free key gives:

```
429 You exceeded your current quota
```

(Your search quota on the free tier is 0, so the message is misleading.)

### Why Tavily?

**Tavily** is a search API built for AI agents.

- Free plan: **1,000 credits/month**, no credit card
- `basic` search = **1 credit**, `advanced` = 2 credits
- Returns clean results: `title`, `url`, `content` (page text already extracted)

### Built-in search vs your own search function

| | Gemini Google Search | Your Tavily function |
|---|---|---|
| Who runs it | Google's servers | Your code |
| Free tier | ❌ No | ✅ 1,000/month |
| See every URL | Only cited ones | ✅ All results |
| Control (domains, count) | Limited | ✅ Full |

### Functions vs web search: what real agents use

Real agents use **both**:

- **Specific functions** for core tasks: exact data, actions (send email, save to DB), private data
- **Web search** as a fallback for open-ended questions (news, general facts)
- Keep tools few (around 5 to 20). Too many confuses the model and costs tokens.

---

## ⚙️ Project Setup

### 1. Install packages

```bash
npm install @google/genai readline-sync
```

### 2. `package.json`

Add this so `import` and top-level `await` work:

```json
{
  "type": "module"
}
```

### 3. `.env` file

```
GEMINI_API_KEY=your_gemini_key
WEATHER_API_KEY=your_weatherapi_key
TAVILY_API_KEY=tvly-your_tavily_key
```

| Key | Get it from |
|---|---|
| `GEMINI_API_KEY` | Google AI Studio |
| `WEATHER_API_KEY` | weatherapi.com |
| `TAVILY_API_KEY` | app.tavily.com |

⚠️ **Never** put keys directly in code and never share them. Add `.env` to `.gitignore`.

### 4. Run

```bash
node --env-file=.env index.js
```

(Needs Node 20.6+. On older versions, use the `dotenv` package.)

Type `exit` to quit.

---

## 💻 Full Code

```js
import { GoogleGenAI } from "@google/genai";
import readlineSync from "readline-sync";

const ai = new GoogleGenAI({}); // reads GEMINI_API_KEY from env
const MODEL = "gemini-3.5-flash-lite";

// ================= 1. TOOL FUNCTIONS =================

async function getWeather({ city }) {
  try {
    const res = await fetch(
      `https://api.weatherapi.com/v1/current.json?key=${process.env.WEATHER_API_KEY}&q=${city}`
    );
    const data = await res.json();

    if (!res.ok) {
      return { error: data.error?.message || `API error: ${res.status}` };
    }

    return {
      city: data.location.name,
      country: data.location.country,
      temp_c: data.current.temp_c,
      feels_like_c: data.current.feelslike_c,
      condition: data.current.condition.text,
      humidity: data.current.humidity,
      wind_kph: data.current.wind_kph,
    };
  } catch (err) {
    return { error: `Request failed: ${err.message}` };
  }
}

async function getCryptoInfo({ coinName }) {
  try {
    const res = await fetch(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=inr&ids=${coinName}`
    );

    if (!res.ok) {
      return { error: `API error: ${res.status}` };
    }

    const data = await res.json();
    const coin = data[0];

    if (!coin) {
      return { error: `Coin "${coinName}" not found` };
    }

    return {
      name: coin.name,
      price: coin.current_price,
      change_24h: coin.price_change_percentage_24h,
      high_24h: coin.high_24h,
      low_24h: coin.low_24h,
      market_cap: coin.market_cap,
    };
  } catch (err) {
    return { error: `Request failed: ${err.message}` };
  }
}

async function webSearch({ query }) {
  console.log(`  🔍 Searching: "${query}"`);

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.TAVILY_API_KEY}`,
      },
      body: JSON.stringify({
        query,
        search_depth: "basic", // 1 credit per search
        max_results: 5,
      }),
    });

    if (!res.ok) return { error: `Search API error: ${res.status}` };

    const data = await res.json();

    for (const r of data.results) {
      console.log(`  🔗 ${r.title} → ${r.url}`);
    }

    return data.results.map((r) => ({
      title: r.title,
      url: r.url,
      content: r.content,
    }));
  } catch (err) {
    return { error: `Request failed: ${err.message}` };
  }
}

// ================= 2. DECLARATIONS =================

const weatherFunction = {
  type: "function",
  name: "getWeather",
  description: "Gets the current weather for a city, like temperature, condition, humidity and wind.",
  parameters: {
    type: "object",
    properties: {
      city: {
        type: "string",
        description: "The city name, e.g. London, Delhi, Mumbai",
      },
    },
    required: ["city"],
  },
};

const cryptoFunction = {
  type: "function",
  name: "getCryptoInfo",
  description:
    "Gets live cryptocurrency market data in INR: price, 24h change, 24h high/low and market cap.",
  parameters: {
    type: "object",
    properties: {
      coinName: {
        type: "string",
        description:
          "The CoinGecko coin id in lowercase, e.g. 'bitcoin', 'ethereum', 'dogecoin', 'solana'. " +
          "Use the full id, not the ticker symbol (use 'bitcoin', not 'BTC').",
      },
    },
    required: ["coinName"],
  },
};

const searchFunction = {
  type: "function",
  name: "webSearch",
  description:
    "Searches the web for current information: news, recent events, facts, or anything " +
    "not covered by the other tools. Do NOT use for weather or crypto prices.",
  parameters: {
    type: "object",
    properties: {
      query: {
        type: "string",
        description: "A short, specific search query, e.g. 'India vs Australia cricket result today'",
      },
    },
    required: ["query"],
  },
};

// ================= 3. AGENT LOOP =================

const toolFns = { getWeather, getCryptoInfo, webSearch };
const tools = [weatherFunction, cryptoFunction, searchFunction];

let lastInteractionId = null; // keeps memory across questions

async function runAgent(userMessage) {
  let interaction = await ai.interactions.create({
    model: MODEL,
    input: userMessage,
    tools,
    ...(lastInteractionId && { previous_interaction_id: lastInteractionId }),
  });

  for (let step = 0; step < 5; step++) {
    const calls = interaction.steps.filter((s) => s.type === "function_call");
    if (calls.length === 0) break;

    const results = await Promise.all(
      calls.map(async (call) => {
        console.log(`  🔧 ${call.name}(${JSON.stringify(call.arguments)})`);
        const fn = toolFns[call.name];
        const output = fn ? await fn(call.arguments) : { error: `Unknown tool ${call.name}` };

        return {
          type: "function_result",
          name: call.name,
          call_id: call.id,
          result: [{ type: "text", text: JSON.stringify(output) }],
        };
      })
    );

    interaction = await ai.interactions.create({
      model: MODEL,
      input: results,
      tools,
      previous_interaction_id: interaction.id,
    });
  }

  lastInteractionId = interaction.id;
  return interaction.output_text;
}

// ================= 4. CHAT LOOP =================

while (true) {
  const question = readlineSync.question("\nYou: ");
  if (question.toLowerCase() === "exit") break;

  try {
    const answer = await runAgent(question);
    console.log(`\nAgent: ${answer}`);
  } catch (err) {
    console.log(`\n⚠️ Error: ${err.message}`);
  }
}
```

---

## 📖 Code Explained

### 1️⃣ Setup

```js
const ai = new GoogleGenAI({});
const MODEL = "gemini-3.5-flash-lite";
```

- Creates the Gemini client. It automatically reads `GEMINI_API_KEY` from the environment.
- `MODEL` keeps the model name in one place.

---

### 2️⃣ Tool Functions

All three follow the **same pattern**:

```
get arguments → call API → handle errors → return clean data
```

#### 🌦️ `getWeather({ city })`

- `{ city }`: Gemini sends arguments as an **object**, so we destructure. The name must match the declaration.
- WeatherAPI returns **one object**. Data is in `data.location` and `data.current`.
- For a wrong city, WeatherAPI sends its own error message ("No matching location found"), which we pass to the LLM.

#### 🪙 `getCryptoInfo({ coinName })`

- CoinGecko returns an **array**, even for one coin (because you can request many: `ids=bitcoin,ethereum`).
- `const coin = data[0];` takes the **first item** (arrays start at index 0).
- A wrong id returns an empty array `[]`, so `data[0]` is `undefined` and we return "Coin not found".

#### 🔍 `webSearch({ query })`

| Line | What it does |
|---|---|
| `console.log("🔍 Searching...")` | Shows you the query the LLM chose (only for you) |
| `fetch(..., { method: "POST" })` | Tavily expects a **POST** request (data in the body) |
| `"Content-Type": "application/json"` | Tells Tavily the body is JSON |
| `Authorization: Bearer ...` | Sends your API key from `.env` |
| `JSON.stringify({...})` | Converts the JS object to a JSON string (HTTP bodies must be text) |
| `search_depth: "basic"` | Cheaper mode, 1 credit |
| `max_results: 5` | Fewer results = fewer tokens for the LLM |
| `for (const r of data.results)` | Prints every URL found (only for you) |
| `.map((r) => ({ title, url, content }))` | Keeps only useful fields for the LLM |

💡 `=> ({ ... })` (with round brackets) means "return this object". Without the brackets, `{ }` would be treated as a code block.

#### 🛡️ The 3 error checks (used in every tool)

1. **`try / catch`** handles network problems (no internet, API down)
2. **`!res.ok`** handles an API error status (`401` wrong key, `429` too many requests)
3. **Empty data** handles a request that worked but had a wrong coin or city

Every tool **returns** an error object. It never crashes.

---

### 3️⃣ Declarations

The "menu card" the LLM reads:

| Field | Purpose |
|---|---|
| `type: "function"` | Marks it as a function tool |
| `name` | Must match the function name, so `toolFns[name]` can find it |
| `description` | Tells the LLM **when** to use the tool |
| `properties` | Arguments to send. Names must match your destructuring |
| property `description` | Tells the LLM **what** to put in |
| `required` | Arguments the LLM must always send |

The search description says **"Do NOT use for weather or crypto prices"**, which steers the LLM to the precise tools for those questions.

---

### 4️⃣ Registering Tools

```js
const toolFns = { getWeather, getCryptoInfo, webSearch };
const tools = [weatherFunction, cryptoFunction, searchFunction];
```

- `toolFns` maps a **name** to the **real function** (used by your code)
- `tools` is the list of **declarations** (sent to the LLM)

---

### 5️⃣ `runAgent()`: Line by Line

#### 🧷 Memory

```js
let lastInteractionId = null;
```

Stores the last interaction ID. It's **outside** the function, so it survives between questions. This is how the agent remembers.

#### 📤 First call

```js
let interaction = await ai.interactions.create({
  model: MODEL,
  input: userMessage,
  tools,
  ...(lastInteractionId && { previous_interaction_id: lastInteractionId }),
});
```

- `let` (not `const`) because it gets replaced later
- `tools` is shorthand for `tools: tools`
- The `...(&&)` trick:
  - First question: `null`, so nothing is added
  - Later questions: adds `previous_interaction_id`, so the conversation continues

#### 🔁 The loop

```js
for (let step = 0; step < 5; step++) {
```

A **safety limit** of max 5 rounds, so it never loops forever or wastes credits.
It loops because some questions need several rounds of tools.

#### 🔍 Find tool requests

```js
const calls = interaction.steps.filter((s) => s.type === "function_call");
if (calls.length === 0) break;
```

- Keeps only the tool requests
- No requests means the final answer is ready, so `break`

#### ⚙️ Run the tools

```js
const results = await Promise.all(
  calls.map(async (call) => { ... })
);
```

- `.map` turns each request into a result
- `Promise.all` runs them **in parallel** (weather + crypto together is faster)

```js
const fn = toolFns[call.name];
```

Looks up the real function by name. **Text from the LLM becomes a real function here.**

```js
const output = fn ? await fn(call.arguments) : { error: `Unknown tool ${call.name}` };
```

⭐ **The most important line.** This is where **your code** runs the function, not the LLM.
The ternary means: if the function exists, run it; otherwise return an error.

#### 📦 Package the result

```js
return {
  type: "function_result",
  name: call.name,
  call_id: call.id,
  result: [{ type: "text", text: JSON.stringify(output) }],
};
```

`call_id` links each result to its request.

#### 📥 Send results back

```js
interaction = await ai.interactions.create({
  model: MODEL,
  input: results,
  tools,
  previous_interaction_id: interaction.id,
});
```

- `input` is now the **tool results**, not a user message
- `tools` is sent again in case another tool is needed
- The server already has the history, so we don't resend it

#### 🏁 After the loop

```js
lastInteractionId = interaction.id;
return interaction.output_text;
```

Saves the ID for the next question and returns the final answer.

---

### 6️⃣ Chat Loop

```js
while (true) {
  const question = readlineSync.question("\nYou: ");
  if (question.toLowerCase() === "exit") break;

  try {
    const answer = await runAgent(question);
    console.log(`\nAgent: ${answer}`);
  } catch (err) {
    console.log(`\n⚠️ Error: ${err.message}`);
  }
}
```

- `readlineSync.question` **waits** for input synchronously, so a plain `while` loop works
- `try/catch` means one failed request shows an error but **doesn't crash** the program
- Type `exit` to quit

---

## 🗺️ Full Flow Example

**User:** `bitcoin price and latest news about it`

```
1. Question → Gemini (with 3 tool declarations)
2. Gemini replies with 2 function_calls:
     getCryptoInfo({ coinName: "bitcoin" })
     webSearch({ query: "bitcoin latest news" })
3. Loop runs both in parallel (Promise.all)
     🔧 getCryptoInfo → CoinGecko → price data
     🔍 webSearch → Tavily → 5 articles (🔗 URLs printed)
4. Results packaged as function_result (linked by call_id)
5. Sent back with previous_interaction_id
6. Gemini reads everything → writes final answer
7. No more function_calls → loop breaks → answer printed
8. lastInteractionId saved → next question remembers this one
```

---

## ❌ Common Errors

| Error | Cause | Fix |
|---|---|---|
| `429 You exceeded your current quota` with `google_search` | Built-in Google Search isn't on the free tier | Remove `{ type: "google_search" }` and use Tavily |
| `429` from Gemini without search | Free tier rate limit | Wait a minute, or check AI Studio usage |
| `401` from Tavily | Wrong or missing `TAVILY_API_KEY` | Check `.env` |
| `Cannot use import statement` | Not an ES module | Add `"type": "module"` to `package.json` |
| `undefined` API keys | `.env` not loaded | Run with `node --env-file=.env index.js` |
| Coin not found | Ticker used instead of id | Use `bitcoin`, not `BTC` (improve the description) |

💡 To debug, print the raw response:

```js
console.dir(interaction.steps, { depth: null });
```

---

## 🧪 Things to Try

| Prompt | Tests |
|---|---|
| `What's the weather in Delhi?` | One tool |
| `What's ETH at?` | Ticker → id conversion |
| `Bitcoin price and weather in Mumbai?` | Two tools in parallel |
| `latest news about bitcoin` | Web search |
| `What's ETH at?` then `and dogecoin?` | Memory |
| `Hi, who are you?` | No tool, direct answer |

---

## 🚀 Next Steps

- ➕ Add more tools (currency converter, news, todo list)
- ✅ Add a confirmation step before risky actions (e.g. sending email)
- 🔌 Learn **MCP** (Model Context Protocol) to plug in ready-made tool sets
- 🤝 Try **multi-agent** systems (several agents, each with its own tools)
- 🏗️ Explore Google's **Agent Development Kit (ADK)** for bigger agents

---

## 🧩 Key Takeaways

1. **The LLM decides, your code executes.** The LLM never runs functions.
2. **Declarations are everything.** The LLM only sees name, description and parameters.
3. **Always return errors**, so the LLM can recover.
4. **The loop is the agent.** Call, run tools, send results, repeat.
5. **The Interactions API stores history** via `previous_interaction_id`.
6. **Use specific tools for precise data, web search for everything else.**
