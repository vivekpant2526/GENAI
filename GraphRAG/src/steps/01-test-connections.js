import { gemini } from "../clients/gemini.js";

async function check(name, operation) {
  try {
    const result = await operation();
    console.log(`${name}: ${result}`);
  } catch (error) {
    console.error(`${name} connection check failed:`, error);
    process.exitCode = 1;
  }
}

await check("Gemini", async () => {
  const response = await gemini.invoke("Reply with one word: ready");
  return response.text.trim();
});
