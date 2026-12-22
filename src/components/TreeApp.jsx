import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from "preact/hooks";
import { TreeCanvas } from "./TreeCanvas.jsx";
import { DetailPanel } from "./DetailPanel.jsx";
import { SearchBox } from "./SearchBox.jsx";
import { OnboardingModal } from "./OnboardingModal.jsx";
import { TreeOutlineModal } from "./TreeOutlineModal.jsx";
import { DEFAULT_LANGUAGE, LanguageContext, dictionaries, isSupportedLanguage, translate } from "../utils/i18n.js";
import { readStorage, writeStorage } from "../utils/storage.js";
import { getRelatives } from "../utils/relations.js";
import { cx } from "../utils/person.js";
import familyData from "../data/family.json";

import "./TreeApp.css";

const LANG_STORAGE_KEY = "family_tree_lang";
const LANGUAGES = Object.keys(dictionaries);
const byId = new Map(familyData.map((d) => [d.id, d]));
const DEFAULT_FOCUS = familyData.find((d) => d.name === "Жаржан")?.id || familyData[0].id;

// The selected person lives in the URL hash so views can be linked and the
// back button walks through previously selected people.
function idFromHash() {
  try {
    const id = decodeURIComponent(window.location.hash.slice(1));
    return byId.has(id) ? id : null;
  } catch {
    return null; // malformed %-escape
  }
}

export function TreeApp() {
  const [lang, setLang] = useState(DEFAULT_LANGUAGE);
  const [selectedNodeId, setSelectedNodeId] = useState(DEFAULT_FOCUS);
  const [isPanelOpen, setIsPanelOpen] = useState(true);
  const selectedRef = useRef(selectedNodeId);
  selectedRef.current = selectedNodeId;
  const outlineRef = useRef(null);
  const homeNode = byId.get(DEFAULT_FOCUS);

  // View transitions waiting for the new selection to reach the DOM.
  const pendingCommits = useRef([]);
  useLayoutEffect(() => {
    for (const resolve of pendingCommits.current.splice(0)) resolve();
  }, [selectedNodeId]);

  // Morphs the tree into its new arrangement (each card has its own
  // view-transition-name, see TreeCanvas). Without support it just updates.
  const selectWithTransition = useCallback((id) => {
    if (!document.startViewTransition || document.hidden) {
      setSelectedNodeId(id);
      return;
    }
    const transition = document.startViewTransition(
      () =>
        new Promise((resolve) => {
          pendingCommits.current.push(resolve);
          setSelectedNodeId(id);
          setTimeout(resolve, 1000); // never leave the page frozen if nothing re-renders
        }),
    );
    // A skipped transition (tab hidden, newer selection) still applies the update.
    transition.ready.catch(() => {});
  }, []);

  // Client-only state is restored after hydration (the server render uses defaults);
  // a layout effect applies it before the first paint.
  useLayoutEffect(() => {
    const savedLang = readStorage(LANG_STORAGE_KEY);
    if (isSupportedLanguage(savedLang)) setLang(savedLang);

    const hashId = idFromHash();
    if (hashId) setSelectedNodeId(hashId);

    const onHashChange = () => {
      // An empty/unknown hash (e.g. going back to the first entry) means the default person
      const id = idFromHash() || DEFAULT_FOCUS;
      if (id !== selectedRef.current) selectWithTransition(id);
      setIsPanelOpen(true);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [selectWithTransition]);

  // Escape closes the detail panel when no modal dialog is open
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (document.querySelector("dialog[open]")) return;
      if (e.target?.tagName === "INPUT") return;
      setIsPanelOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = translate(lang, "appTitle");
  }, [lang]);

  const changeLanguage = (next) => {
    setLang(next);
    writeStorage(LANG_STORAGE_KEY, next);
  };

  // Selecting the current person toggles the panel; `open` forces it open.
  const handleSelect = useCallback(
    (id, { open = false } = {}) => {
      if (id === selectedRef.current) {
        setIsPanelOpen((prev) => open || !prev);
        return;
      }
      selectWithTransition(id);
      setIsPanelOpen(true);
      history.pushState(null, "", `#${encodeURIComponent(id)}`);
    },
    [selectWithTransition],
  );

  const selectedNode = byId.get(selectedNodeId);
  // Shared by the canvas layout and the detail panel
  const relatives = useMemo(() => getRelatives(familyData, selectedNode), [selectedNode]);

  return (
    <LanguageContext.Provider value={lang}>
      <div className="app-container">
        <header className="app-header">
          <h1>{translate(lang, "appTitle")}</h1>
          <div className="header-actions">
            <SearchBox data={familyData} onSelect={handleSelect} />
            <button
              type="button"
              className="btn outline-btn"
              onClick={() => outlineRef.current?.showModal()}
              aria-label={translate(lang, "outlineOpen")}
              title={translate(lang, "outlineOpen")}
            >
              <svg
                aria-hidden="true"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <line x1="3" y1="6" x2="3.01" y2="6" />
                <line x1="3" y1="12" x2="3.01" y2="12" />
                <line x1="3" y1="18" x2="3.01" y2="18" />
              </svg>
              <span className="outline-btn-label">{translate(lang, "outlineOpen")}</span>
            </button>
            <div className="lang-switcher">
              {LANGUAGES.map((code) => (
                <button
                  key={code}
                  className={cx("btn", lang === code && "active")}
                  aria-pressed={lang === code}
                  onClick={() => changeLanguage(code)}
                >
                  {code.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="app-main">
          <TreeCanvas
            data={familyData}
            relatives={relatives}
            onSelect={handleSelect}
            selectedId={selectedNodeId}
            isPanelOpen={isPanelOpen}
          />
          <DetailPanel
            data={familyData}
            node={selectedNode}
            relatives={relatives}
            onSelect={handleSelect}
            isOpen={isPanelOpen}
            onClose={() => setIsPanelOpen(false)}
            homeId={DEFAULT_FOCUS}
            homeName={homeNode?.name || ""}
          />
        </main>
        <OnboardingModal />
        <TreeOutlineModal
          dialogRef={outlineRef}
          data={familyData}
          selectedId={selectedNodeId}
          onSelect={handleSelect}
        />
      </div>
    </LanguageContext.Provider>
  );
}
