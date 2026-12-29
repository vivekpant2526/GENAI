import { createInterface } from "node:readline";
import { ask } from "../ask.js";
import { driver } from "../clients/neo4j.js";

const MAX_EVIDENCE_LINES = 20;
const MAX_HISTORY = 4; // how many past questions to remember

function show(question, { route, answer, evidence }) {
  const names = [...route.movies, ...route.people].join(", ") || "none";
  console.log(`\nAnswer: ${answer}`);
  if (route.standaloneQuestion !== question) console.log(`\nUnderstood as: ${route.standaloneQuestion}`);
  console.log(`\nType: ${route.type} | names: ${names}`);

  if (evidence.length > 0) {
    console.log("Evidence:");
    for (const line of evidence.slice(0, MAX_EVIDENCE_LINES)) console.log(`  ${line}`);
    const hidden = evidence.length - MAX_EVIDENCE_LINES;
    if (hidden > 0) console.log(`  ...and ${hidden} more`);
  }
}

const terminal = createInterface({ input: process.stdin, output: process.stdout, prompt: "\nYou: " });

let history = [];

console.log('Ask about the films. Type "exit" to stop.');
terminal.prompt();

for await (const line of terminal) {
  const question = line.trim();
  if (question.toLowerCase() === "exit") break;

  if (question) {
    console.log("Thinking...");
    try {
      const result = await ask(question, history);
      show(question, result);
      history = [...history, { question, answer: result.answer }].slice(-MAX_HISTORY);
    } catch (error) {
      console.log(`\nSomething went wrong: ${error.message.slice(0, 300)}`);
    }
  }
  terminal.prompt();
}

terminal.close();
await driver.close();
console.log("Bye!");
