import { findByName, makeKey } from "./names.js";
import { getAllNames } from "./queries.js";

// A normal "we have no answer" result, not a crash
export class NoAnswer extends Error {}

let cachedNames;

async function loadNames() {
  if (!cachedNames) {
    const rows = await getAllNames();
    cachedNames = rows.map((row) => ({ ...row, key: makeKey(row.name) }));
  }
  return cachedNames;
}

// kinds: any of "Movie", "Person", "Company"
export async function findEntity(name, kinds) {
  const entities = (await loadNames()).filter((entity) => kinds.includes(entity.kind));
  const { match, options } = findByName(name, entities);
  if (match) return match;

  if (options.length === 0) throw new NoAnswer(`I couldn't find "${name}" in the film data.`);
  const list = options.slice(0, 6).map((option) => option.name).join(", ");
  throw new NoAnswer(`"${name}" could mean more than one: ${list}. Please use the full name.`);
}

export async function findEntities(names, kinds) {
  const found = [];
  for (const name of names) found.push(await findEntity(name, kinds));
  return found;
}
