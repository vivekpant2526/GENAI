import { GoogleGenAI } from "@google/genai";
import readlineSync from "readline-sync";
import 'dotenv/config';

const ai = new GoogleGenAI({apiKey: process.env.GEMINI_API_KEY}); // reads GEMINI_API_KEY from env
const MODEL = "gemini-3.5-flash-lite";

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

const toolFns = { getWeather, getCryptoInfo};
const tools = [weatherFunction, cryptoFunction];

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

// Chat loop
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