import { readdir, readFile } from "node:fs/promises";

const CSV_PATH = "data/raw/bollywood_movies_answer_key.csv";
const EXTRACTED_DIR = "data/extracted";

// Our answer key has no commas or quotes inside a field, so a simple split is safe.
const [headerLine, ...rowLines] = (await readFile(CSV_PATH, "utf8")).trim().split(/\r?\n/);
const headers = headerLine.split(",");
const answers = new Map();

for (const line of rowLines) {
  const values = line.split(",");
  const row = Object.fromEntries(headers.map((header, i) => [header, values[i]]));
  answers.set(`m${row.id.padStart(3, "0")}`, row);
}

const list = (value) => (value ? value.split("; ") : []);
const sequelTypes = { "": "none", "sequel to": "sequel", "spiritual sequel to": "spiritual_sequel" };

const fields = {
  title: (row, movie) => [[row.title], [movie.title]],
  releaseDate: (row, movie) => [[row.release_date], [movie.releaseDate]],
  directors: (row, movie) => [list(row.directors), movie.directors],
  actors: (row, movie) => [list(row.actors), movie.actors],
  companies: (row, movie) => [list(row.production_houses), movie.companies],
  genres: (row, movie) => [list(row.genres), movie.genres],
  themes: (row, movie) => [list(row.themes), movie.themes],
  sequelType: (row, movie) => [[sequelTypes[row.sequel_type]], [movie.sequelType]],
  sequelTo: (row, movie) => [list(row.sequel_to), list(movie.sequelTo)],
};

const totals = {};
for (const field of Object.keys(fields)) totals[field] = { correct: 0, extra: 0, missing: 0 };

const files = (await readdir(EXTRACTED_DIR)).filter((name) => /^m\d{3}\.json$/.test(name)).sort();
if (files.length === 0) throw new Error("No extracted films found. Run 03-extract.js first.");

const mistakes = [];

for (const file of files) {
  const movie = JSON.parse(await readFile(`${EXTRACTED_DIR}/${file}`, "utf8"));
  const row = answers.get(movie.movieId);

  for (const [field, getValues] of Object.entries(fields)) {
    const [expected, actual] = getValues(row, movie).map((values) => new Set(values));

    for (const value of actual) {
      if (expected.has(value)) {
        totals[field].correct += 1;
      } else {
        totals[field].extra += 1;
        mistakes.push(`${movie.movieId} ${row.title} | ${field} | extra: ${value}`);
      }
    }
    for (const value of expected) {
      if (!actual.has(value)) {
        totals[field].missing += 1;
        mistakes.push(`${movie.movieId} ${row.title} | ${field} | missing: ${value}`);
      }
    }
  }
}

const percent = (part, whole) => (whole === 0 ? "-" : `${((100 * part) / whole).toFixed(1)}%`);
const table = {};
for (const [field, { correct, extra, missing }] of Object.entries(totals)) {
  table[field] = {
    correct,
    extra,
    missing,
    precision: percent(correct, correct + extra),
    recall: percent(correct, correct + missing),
  };
}

console.log(`Scored ${files.length} films`);
console.table(table);
console.log(mistakes.length ? `Mistakes:\n${mistakes.join("\n")}` : "No mistakes found.");
