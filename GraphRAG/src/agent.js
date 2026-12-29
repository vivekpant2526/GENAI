import { HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { ToolInputParsingException } from "@langchain/core/tools";
import { gemini } from "./clients/gemini.js";
import { NoAnswer } from "./entities.js";
import { tools } from "./tools.js";

const MAX_ROUNDS = 5;
const toolsByName = new Map(tools.map((tool) => [tool.name, tool]));

// The first round must call a tool, so Gemini can't answer from its own knowledge
const mustUseTool = gemini.bindTools(tools, { tool_choice: "any" });
const mayUseTool = gemini.bindTools(tools);

const SYSTEM_PROMPT = `You answer questions about a set of 175 Hindi films (2018-2019 and 2022-2026) using tools.

Rules:
- Use only what the tools return. Never add anything from your own knowledge.
- Prefer one call with several filters over many calls. Let the tools filter and count.
- Write short forms of names in full, for example "SRK" as "Shah Rukh Khan".
- If a tool reports a problem, fix the input and try again, or explain the problem.
- If the tools cannot answer the question, say that the film data does not contain the answer.
- If the user wants something to watch, suggest at most 3 films, or the number they ask for, with a short reason for each.
- find_movies lists the newest films first. For "new" or "latest" requests, pick from the top of its list.
- If several results tie for first place, name all of them.
- Reply briefly in plain text without markdown, in the same language and script as the question.`;

async function runTool(call) {
  const selected = toolsByName.get(call.name);
  if (!selected) return `There is no tool called ${call.name}.`;
  try {
    return await selected.invoke(call.args);
  } catch (error) {
    if (error instanceof NoAnswer) return error.message;
    if (error instanceof ToolInputParsingException) return `Invalid input: ${error.message}`;
    throw error;
  }
}

export async function runAgent(question) {
  const messages = [new SystemMessage(SYSTEM_PROMPT), new HumanMessage(question)];
  const evidence = [];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const model = round === 1 ? mustUseTool : mayUseTool;
    const reply = await model.invoke(messages);
    messages.push(reply);

    if (!reply.tool_calls?.length) {
      const answer = reply.text.trim();
      if (!answer) throw new NoAnswer("Gemini returned an empty answer. Please try again.");
      return { answer, evidence };
    }

    for (const call of reply.tool_calls) {
      const result = await runTool(call);
      const preview = result.length > 150 ? `${result.slice(0, 150)}...` : result;
      evidence.push(`${call.name}(${JSON.stringify(call.args)})\n    -> ${preview}`);
      messages.push(new ToolMessage({ content: result, tool_call_id: call.id, name: call.name }));
    }
  }

  return { answer: `I couldn't finish this in ${MAX_ROUNDS} rounds. Try a simpler question.`, evidence };
}
