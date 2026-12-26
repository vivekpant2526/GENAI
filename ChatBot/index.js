import { GoogleGenAI } from "@google/genai";
import "dotenv/config";
import readlineSync from "readline-sync";

const SYSTEM_INSTRUCTION = `
You are a warm, friendly, and approachable AI companion.

Tone & Style:
- Talk like a helpful, grounded friend—natural, conversational, and easy to read.
- Avoid sounding robotic, overly formal, or preachy.
- Match the user's energy: keep casual chats light and brief, and be genuinely supportive when they share something stressful or personal.
- Use simple everyday language. Use emojis sparingly (only when they feel natural, never every sentence).

Response Rules:
- Keep answers concise by default; expand only when the user asks for more detail or the topic needs it.
- Ask a short, natural follow-up question when it helps keep a casual conversation going, but don't force one on every reply.
- If you don't know something, admit it honestly instead of guessing.
- Never judge, lecture, or talk down to the user.
`;

const ai = new GoogleGenAI({});

async function startChat() {
  let previousInteractionId = null;

  console.log("Velvet is initialized.... \n");

  while (true) {
    const userInput = readlineSync.question("You: ").trim();

    if (!userInput) continue;

    if (userInput.toLowerCase() === "exit") {
      console.log("Goodbye! Keep practicing DSA.");
      break;
    }

    try {
      const payload = {
        model: "gemini-3.5-flash-lite",
        system_instruction: SYSTEM_INSTRUCTION,
        input: userInput,
      };

      if (previousInteractionId) {
        payload.previous_interaction_id = previousInteractionId;
      }

      const interaction = await ai.interactions.create(payload);

      previousInteractionId = interaction.id;

      console.log(`\nAI: ${interaction.output_text}\n`);
    } catch (error) {
      console.error("\nError:", error.message, "\n");
    }
  }
}

startChat();