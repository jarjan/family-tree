// Small display helpers shared by the components.

const MONTHS_KK = [
  "қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым",
  "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан",
];

const MONTHS_EN = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "Name LastName", or just the name when there is no last name. */
export const fullName = (person) => [person.name, person.lastName].filter(Boolean).join(" ");

/** Two-letter initials for avatars: first letters of name and last name, else the name's first two. */
export const getInitials = (person) =>
  (person.lastName ? person.name[0] + person.lastName[0] : person.name.slice(0, 2)).toUpperCase();

/** Joins the truthy class names: cx("a", cond && "b") -> "a b". */
export const cx = (...classes) => classes.filter(Boolean).join(" ");

/**
 * Formats YYYY, YYYY-MM, or YYYY-MM-DD in Kazakh or English without relying on
 * browser-dependent Intl Kazakh month tables.
 */
export function formatBirthday(birthday, lang = "kk") {
  if (!birthday) return null;
  const parts = String(birthday).split("-").map(Number);
  const [year, month, day] = parts;
  if (!year) return { text: birthday, isFullDate: false };
  const months = lang === "kk" ? MONTHS_KK : MONTHS_EN;

  if (month >= 1 && month <= 12) {
    const monthName = months[month - 1];
    if (day >= 1 && day <= 31) {
      return {
        text: lang === "kk" ? `${day} ${monthName} ${year}` : `${monthName} ${day}, ${year}`,
        isFullDate: true,
      };
    }
    return {
      text: lang === "kk" ? `${monthName} ${year}` : `${monthName} ${year}`,
      isFullDate: true,
    };
  }
  return { text: String(year), isFullDate: false };
}
