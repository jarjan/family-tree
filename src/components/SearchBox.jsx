import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useT } from "../utils/i18n.js";
import { cx, fullName } from "../utils/person.js";
import { buildSearchIndex, searchPeople } from "../utils/search.js";
import "./SearchBox.css";

const MAX_RESULTS = 8;

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function SearchBox({ data, onSelect }) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef(null);
  const optionRefs = useRef([]);

  const entries = useMemo(() => buildSearchIndex(data), [data]);
  const results = useMemo(() => searchPeople(entries, query, MAX_RESULTS), [entries, query]);

  const showList = isOpen && query.trim() !== "";

  // Keep active keyboard-selected option visible inside the scrollable listbox
  useEffect(() => {
    if (showList && optionRefs.current[activeIdx]) {
      optionRefs.current[activeIdx].scrollIntoView({ block: "nearest" });
    }
  }, [activeIdx, showList]);

  // Global shortcuts: `/` or Cmd/Ctrl+K opens and focuses search
  useEffect(() => {
    const onKeyDown = (e) => {
      if (document.querySelector("dialog[open]")) return;
      const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      const isSlash = !e.metaKey && !e.ctrlKey && !e.altKey && e.key === "/" && !isTypingTarget(e.target);
      if (isCmdK || isSlash) {
        e.preventDefault();
        setIsExpanded(true);
        setIsOpen(true);
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const closeSearch = () => {
    setQuery("");
    setIsOpen(false);
    setIsExpanded(false);
    inputRef.current?.blur();
  };

  const choose = (entry) => {
    onSelect(entry.person.id, { open: true });
    closeSearch();
  };

  const openMobileSearch = () => {
    setIsExpanded(true);
    setIsOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, Math.max(0, results.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && results[activeIdx]) {
      e.preventDefault();
      choose(results[activeIdx]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeSearch();
    }
  };

  return (
    <div className={cx("search-box", isExpanded && "expanded")}>
      <button
        type="button"
        className="btn search-mobile-toggle"
        onClick={openMobileSearch}
        aria-label={t("searchOpen")}
        aria-expanded={isExpanded}
      >
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      </button>

      <div className="search-field">
        <input
          ref={inputRef}
          type="search"
          className="search-input"
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          role="combobox"
          aria-expanded={showList}
          aria-controls="search-results"
          aria-autocomplete="list"
          aria-activedescendant={showList && results[activeIdx] ? `search-result-${activeIdx}` : undefined}
          value={query}
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setActiveIdx(0);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          onBlur={() => {
            setIsOpen(false);
            if (!query.trim()) setIsExpanded(false);
          }}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className="search-mobile-close"
          onMouseDown={(e) => e.preventDefault()}
          onClick={closeSearch}
          aria-label={t("searchClose")}
        >
          ×
        </button>
      </div>

      {showList && (
        <ul
          id="search-results"
          className="search-results glass"
          role="listbox"
          // Keep focus in the input while clicking/scrolling so blur doesn't collapse the menu first.
          onMouseDown={(e) => e.preventDefault()}
        >
          {results.length === 0 && <li className="search-empty">{t("noResults")}</li>}
          {results.map((entry, i) => {
            const birthYear = entry.birthday ? entry.birthday.slice(0, 4) : "";
            return (
              <li
                key={entry.person.id}
                ref={(el) => {
                  optionRefs.current[i] = el;
                }}
                id={`search-result-${i}`}
                role="option"
                aria-selected={i === activeIdx}
                className={cx("search-result", i === activeIdx && "active")}
                onClick={() => choose(entry)}
                onMouseEnter={() => setActiveIdx(i)}
              >
                <span className="search-name">
                  {fullName(entry.person)}
                  {birthYear && <span className="search-year"> · {birthYear}</span>}
                </span>
                <span className="search-hint">
                  {entry.matchedNotes ? (
                    t("matchInNotes")
                  ) : entry.fatherName ? (
                    <>
                      <span aria-hidden="true">← </span>
                      <span className="sr-only">{t("hintFather")} </span>
                      {entry.fatherName}
                    </>
                  ) : entry.spouseName ? (
                    <>
                      <span aria-hidden="true">⚭ </span>
                      <span className="sr-only">{t("hintSpouse")} </span>
                      {entry.spouseName}
                    </>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
