// Search indexing, Kazakh variant folding, and Latin transliteration.
import { fullName } from "./person.js";

const TRANSLIT_MAP = {
  а: "a", ә: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "zh",
  з: "z", и: "i", й: "y", к: "k", қ: "q", л: "l", м: "m", н: "n", ң: "n", о: "o",
  ө: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ұ: "u", ү: "u", ф: "f", х: "kh",
  һ: "h", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ы: "y", і: "i", э: "e", ю: "yu", я: "ya",
};

const FOLD_MAP = {
  ә: "а", ғ: "г", қ: "к", ң: "н", ө: "о", ұ: "у", ү: "у", һ: "х", і: "и", ё: "е",
};

export const normalizeQuery = (s) => (s || "").toLocaleLowerCase("kk").trim();

/** Transliterates Kazakh Cyrillic text to lowercase Latin for Latin search queries. */
export function transliterate(text) {
  return [...normalizeQuery(text)].map((ch) => TRANSLIT_MAP[ch] ?? ch).join("");
}

/**
 * Folds Kazakh-specific letters and common labial assimilation (`нб` -> `мб`)
 * so alternate spellings like "Алмағанбет" match "Алмағамбет".
 */
export function foldKazakh(text) {
  const folded = [...normalizeQuery(text)].map((ch) => FOLD_MAP[ch] ?? ch).join("");
  return folded.replaceAll("нб", "мб").replaceAll("нп", "мп");
}

/** Builds searchable index entries for all people in the dataset. */
export function buildSearchIndex(data) {
  const byId = new Map(data.map((d) => [d.id, d]));
  return data.map((person) => {
    const name = fullName(person);
    const father = person.fatherId ? byId.get(person.fatherId) : null;
    const spouse = person.spouseOf ? byId.get(person.spouseOf) : null;
    const notes = person.notes || "";
    const birthday = person.birthday || "";
    return {
      person,
      nameLower: normalizeQuery(name),
      nameFolded: foldKazakh(name),
      nameLatin: transliterate(name),
      notesLower: normalizeQuery(notes),
      notesFolded: foldKazakh(notes),
      notesLatin: transliterate(notes),
      birthday,
      fatherName: father?.name || "",
      spouseName: spouse?.name || "",
    };
  });
}

/**
 * Searches indexed people and ranks matches:
 *   0 = name starts with query
 *   1 = name contains query (exact, folded, or Latin)
 *   2 = birthday or notes match
 */
export function searchPeople(entries, rawQuery, limit = 8) {
  const q = normalizeQuery(rawQuery);
  if (!q) return [];
  const qFold = foldKazakh(q);
  const qLat = transliterate(q);

  const matches = [];
  for (const entry of entries) {
    let rank = -1;
    let matchedNotes = false;

    if (entry.nameLower.startsWith(q) || entry.nameFolded.startsWith(qFold) || entry.nameLatin.startsWith(qLat)) {
      rank = 0;
    } else if (
      entry.nameLower.includes(q) ||
      entry.nameFolded.includes(qFold) ||
      entry.nameLatin.includes(qLat)
    ) {
      rank = 1;
    } else if (
      (entry.birthday && entry.birthday.includes(q)) ||
      (entry.notesLower && (entry.notesLower.includes(q) || entry.notesFolded.includes(qFold) || entry.notesLatin.includes(qLat)))
    ) {
      rank = 2;
      matchedNotes = !entry.birthday.includes(q);
    }

    if (rank !== -1) {
      matches.push({ ...entry, rank, matchedNotes });
    }
  }

  return matches
    .sort((a, b) => a.rank - b.rank || a.nameLower.localeCompare(b.nameLower, "kk"))
    .slice(0, limit);
}
