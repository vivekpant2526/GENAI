import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const inputDirectory = path.join(projectRoot, 'data', 'raw');
const outputDirectory = path.join(projectRoot, 'data', 'chunks');
const standardFontDataUrl = `${path.join(
  projectRoot,
  'node_modules',
  'pdfjs-dist',
  'standard_fonts',
).replace(/\\/g, '/')}/`;
const headingMinSize = 12; // film titles are 13pt, body text is 11pt

function addPageToFilms(items, pageNumber, films) {
  for (const item of items) {
    if (!('str' in item)) continue;

    const text = item.str.trim();
    if (!text) continue;

    if (item.height > headingMinSize) {
      films.push({ title: text, pageNumber, lines: [] });
    } else if (films.length > 0) {
      films.at(-1).lines.push(text);
    }
  }
}

async function extractChunks(pdfPath) {
  const pdfData = new Uint8Array(await readFile(pdfPath));
  const loadingTask = getDocument({ data: pdfData, standardFontDataUrl });
  const films = [];

  try {
    const pdf = await loadingTask.promise;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const textContent = await page.getTextContent();
      addPageToFilms(textContent.items, pageNumber, films);
    }
  } finally {
    await loadingTask.destroy();
  }

  if (films.length === 0) {
    throw new Error(`No film titles found in PDF: ${path.basename(pdfPath)}`);
  }

  return films.map((film, index) => ({
    movieId: `m${String(index + 1).padStart(3, '0')}`,
    title: film.title,
    pageNumber: film.pageNumber,
    text: `${film.title}\n${film.lines.join(' ')}`,
  }));
}

async function main() {
  const pdfFiles = (await readdir(inputDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && path.extname(entry.name).toLowerCase() === '.pdf')
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));

  if (pdfFiles.length === 0) {
    throw new Error(`No PDF files found in ${inputDirectory}`);
  }

  await mkdir(outputDirectory, { recursive: true });

  for (const fileName of pdfFiles) {
    const pdfPath = path.join(inputDirectory, fileName);
    const chunks = await extractChunks(pdfPath);
    const outputPath = path.join(
      outputDirectory,
      `${path.basename(fileName, path.extname(fileName))}.chunks.json`,
    );

    await writeFile(
      outputPath,
      `${JSON.stringify({
        source: fileName,
        chunking: 'one-film-per-chunk',
        chunks,
      }, null, 2)}\n`,
      'utf8',
    );
    console.log(`Created ${chunks.length} chunks from ${fileName}: ${outputPath}`);
  }
}

main().catch((error) => {
  console.error('Failed to chunk PDF files:', error);
  process.exitCode = 1;
});