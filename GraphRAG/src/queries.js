import { driver } from "./clients/neo4j.js";

async function run(query, params = {}) {
  const { records } = await driver.executeQuery(query, params, { routing: "READ" });
  return records.map((record) => record.toObject());
}

// Shared by findMovies and all the count queries. An empty list or null means "no filter".
const FILTERED_MOVIES = `
    MATCH (m:Movie)
    WHERE m.inDataset
      AND all(x IN $actorIds WHERE EXISTS { MATCH (:Person {id: x})-[:ACTED_IN]->(m) })
      AND all(x IN $directorIds WHERE EXISTS { MATCH (:Person {id: x})-[:DIRECTED]->(m) })
      AND all(x IN $companyIds WHERE EXISTS { MATCH (:Company {id: x})-[:PRODUCED]->(m) })
      AND all(x IN $genres WHERE EXISTS { MATCH (m)-[:HAS_GENRE]->(:Genre {name: x}) })
      AND all(x IN $themes WHERE EXISTS { MATCH (m)-[:HAS_THEME]->(:Theme {name: x}) })
      AND ($yearFrom IS NULL OR m.year >= $yearFrom)
      AND ($yearTo IS NULL OR m.year <= $yearTo)`;

export const CYPHER = {
  allNames: `
    MATCH (n:Movie|Person|Company)
    RETURN n.id AS id, coalesce(n.title, n.name) AS name, labels(n)[0] AS kind`,

  movieFacts: `
    MATCH (m:Movie) WHERE m.id IN $ids
    RETURN m.id AS id, m.title AS title, m.year AS year, toString(m.releaseDate) AS releaseDate,
           [(p:Person)-[:DIRECTED]->(m) | p.name] AS directors,
           [(p:Person)-[:ACTED_IN]->(m) | p.name] AS actors,
           [(c:Company)-[:PRODUCED]->(m) | c.name] AS companies,
           [(m)-[:HAS_GENRE]->(g:Genre) | g.name] AS genres,
           [(m)-[:HAS_THEME]->(t:Theme) | t.name] AS themes,
           [(m)-[:SEQUEL_TO]->(e:Movie) | e.title + ' (' + toString(e.year) + ')'] AS sequelTo,
           [(s:Movie)-[:SEQUEL_TO]->(m) | s.title + ' (' + toString(s.year) + ')'] AS followedBy,
           m.text AS text`,

  personFilms: `
    MATCH (m:Movie)
    WHERE all(personId IN $ids WHERE EXISTS {
      MATCH (:Person {id: personId})-[:ACTED_IN|DIRECTED]->(m)
    })
    RETURN m.title AS title, m.year AS year,
           [(p:Person)-[r:ACTED_IN|DIRECTED]->(m) WHERE p.id IN $ids | {person: p.name, role: type(r)}] AS roles
    ORDER BY year DESC, title`,

  directorOtherFilms: `
    MATCH (m:Movie {id: $id})<-[:DIRECTED]-(d:Person)-[:DIRECTED]->(other:Movie)
    WHERE other <> m
    RETURN m.title AS film, d.name AS director, other.title AS otherFilm, other.year AS year
    ORDER BY year DESC, otherFilm`,

  castOtherDirectors: `
    MATCH (m:Movie {id: $id})<-[:ACTED_IN]-(a:Person)-[:ACTED_IN]->(other:Movie)<-[:DIRECTED]-(d:Person)
    WHERE other <> m AND NOT EXISTS { MATCH (d)-[:DIRECTED]->(m) }
    RETURN m.title AS film, a.name AS actor, other.title AS otherFilm, d.name AS director
    ORDER BY director, actor, otherFilm`,

  similarMovies: `
    MATCH (m:Movie {id: $id})-[:ACTED_IN|DIRECTED|HAS_GENRE|HAS_THEME]-(x)
          -[:ACTED_IN|DIRECTED|HAS_GENRE|HAS_THEME]-(rec:Movie)
    WHERE rec <> m
    WITH m, rec, collect(DISTINCT x) AS shared
    WITH m, rec, shared,
         reduce(s = 0, n IN shared | s + CASE WHEN n:Person THEN 3 ELSE 1 END) AS score
    RETURN m.title AS film, rec.title AS title, rec.year AS year, score,
           [n IN shared WHERE n:Person | n.name] AS sharedPeople,
           [n IN shared WHERE n:Genre | n.name] AS sharedGenres,
           [n IN shared WHERE n:Theme | n.name] AS sharedThemes
    ORDER BY score DESC, year DESC, title
    LIMIT 5`,

  connection: `
    MATCH path = SHORTEST 1 (a:Movie|Person {id: $from})-[:ACTED_IN|DIRECTED]-+(b:Movie|Person {id: $to})
    RETURN [n IN nodes(path) | coalesce(n.title, n.name)] AS names,
           [r IN relationships(path) | type(r)] AS links,
           length(path) AS hops`,

  linkedSequels: `
    MATCH (m:Movie)-[:SEQUEL_TO]-(s:Movie)
    WHERE m.id IN $ids AND s.inDataset AND NOT s.id IN $ids
    RETURN DISTINCT s.id AS id`,

  findMovies: `${FILTERED_MOVIES}
    RETURN m.title AS title, toString(m.releaseDate) AS releaseDate,
           [(d:Person)-[:DIRECTED]->(m) | d.name] AS directors
    ORDER BY releaseDate DESC, title`,

  countByYear: `${FILTERED_MOVIES}
    RETURN toString(m.year) AS name, count(m) AS films
    ORDER BY films DESC, name`,

  countByGenre: `${FILTERED_MOVIES}
    MATCH (m)-[:HAS_GENRE]->(x:Genre)
    RETURN x.name AS name, count(DISTINCT m) AS films
    ORDER BY films DESC, name`,

  countByTheme: `${FILTERED_MOVIES}
    MATCH (m)-[:HAS_THEME]->(x:Theme)
    RETURN x.name AS name, count(DISTINCT m) AS films
    ORDER BY films DESC, name`,

  countByActor: `${FILTERED_MOVIES}
    MATCH (m)<-[:ACTED_IN]-(x:Person)
    RETURN x.name AS name, count(DISTINCT m) AS films
    ORDER BY films DESC, name`,

  countByDirector: `${FILTERED_MOVIES}
    MATCH (m)<-[:DIRECTED]-(x:Person)
    RETURN x.name AS name, count(DISTINCT m) AS films
    ORDER BY films DESC, name`,

  countByCompany: `${FILTERED_MOVIES}
    MATCH (m)<-[:PRODUCED]-(x:Company)
    RETURN x.name AS name, count(DISTINCT m) AS films
    ORDER BY films DESC, name`,

  coworkers: `
    MATCH (p:Person {id: $id})-[:ACTED_IN|DIRECTED]->(m:Movie)<-[:ACTED_IN|DIRECTED]-(other:Person)
    WHERE other <> p
    RETURN other.name AS name, count(DISTINCT m) AS films, collect(DISTINCT m.title) AS titles
    ORDER BY films DESC, name`,

  // Two MATCH clauses, so a film that all three people share is counted too
  commonCoworkers: `
    MATCH (a:Person {id: $first})-[:ACTED_IN|DIRECTED]->(m1:Movie)<-[:ACTED_IN|DIRECTED]-(x:Person)
    WHERE x <> a
    WITH x, collect(DISTINCT m1.title) AS filmsWithFirst
    MATCH (x)-[:ACTED_IN|DIRECTED]->(m2:Movie)<-[:ACTED_IN|DIRECTED]-(b:Person {id: $second})
    WHERE x <> b
    RETURN x.name AS name, filmsWithFirst, collect(DISTINCT m2.title) AS filmsWithSecond
    ORDER BY name`,
};

const COUNT_QUERIES = {
  year: CYPHER.countByYear,
  genre: CYPHER.countByGenre,
  theme: CYPHER.countByTheme,
  actor: CYPHER.countByActor,
  director: CYPHER.countByDirector,
  company: CYPHER.countByCompany,
};

export const getAllNames = () => run(CYPHER.allNames);
export const getPersonFilms = (ids) => run(CYPHER.personFilms, { ids });
export const getDirectorOtherFilms = (id) => run(CYPHER.directorOtherFilms, { id });
export const getCastOtherDirectors = (id) => run(CYPHER.castOtherDirectors, { id });
export const getSimilarMovies = (id) => run(CYPHER.similarMovies, { id });
export const getConnection = (from, to) => run(CYPHER.connection, { from, to });
export const getLinkedSequels = async (ids) => (await run(CYPHER.linkedSequels, { ids })).map((row) => row.id);

export const findMovies = (filters) => run(CYPHER.findMovies, filters);
export const countMovies = (groupBy, filters) => run(COUNT_QUERIES[groupBy], filters);
export const getCoworkers = (id) => run(CYPHER.coworkers, { id });
export const getCommonCoworkers = (first, second) => run(CYPHER.commonCoworkers, { first, second });

export async function getMovieFacts(ids) {
  const rows = await run(CYPHER.movieFacts, { ids });
  return rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}
