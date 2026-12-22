import { useMemo, useState } from "preact/hooks";
import { useT } from "../utils/i18n.js";
import { cx, fullName } from "../utils/person.js";
import { getTreeStats } from "../utils/path.js";
import "./TreeOutlineModal.css";

function OutlineBranch({ person, childrenByFather, spousesByPerson, selectedId, onPick, depth }) {
  const [expanded, setExpanded] = useState(depth < 2);
  const kids = childrenByFather.get(person.id) || [];
  const spouses = spousesByPerson.get(person.id) || [];
  const label = fullName(person);
  const year = person.birthday ? person.birthday.slice(0, 4) : "";

  const entry = (
    <span className="outline-row">
      <button
        type="button"
        className={cx("outline-person", person.id === selectedId && "active", person.gender === "female" && "female")}
        onClick={() => onPick(person.id)}
      >
        {label}
        {year && <span className="outline-year"> ({year})</span>}
      </button>
      {spouses.map((sp) => (
        <button
          key={sp.id}
          type="button"
          className={cx("outline-spouse", sp.id === selectedId && "active")}
          onClick={() => onPick(sp.id)}
        >
          <span aria-hidden="true">⚭ </span>
          {fullName(sp)}
        </button>
      ))}
    </span>
  );

  if (!kids.length) {
    return <li className="outline-leaf">{entry}</li>;
  }

  return (
    <li className="outline-branch">
      <div className="outline-branch-head">
        <button
          type="button"
          className={cx("outline-toggle", expanded && "open")}
          aria-expanded={expanded}
          aria-label={label}
          onClick={() => setExpanded((prev) => !prev)}
        >
          <span aria-hidden="true">▸</span>
        </button>
        {entry}
      </div>
      {expanded && (
        <ul className="outline-list">
          {kids.map((child) => (
            <OutlineBranch
              key={child.id}
              person={child}
              childrenByFather={childrenByFather}
              spousesByPerson={spousesByPerson}
              selectedId={selectedId}
              onPick={onPick}
              depth={depth + 1}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Collapsible full-tree outline inside a native modal <dialog>. */
export function TreeOutlineModal({ dialogRef, data, selectedId, onSelect }) {
  const t = useT();

  const { roots, childrenByFather, spousesByPerson, stats } = useMemo(() => {
    const byId = new Map(data.map((d) => [d.id, d]));
    const childrenByFather = new Map();
    const spousesByPerson = new Map();

    for (const p of data) {
      if (p.fatherId && byId.has(p.fatherId)) {
        if (!childrenByFather.has(p.fatherId)) childrenByFather.set(p.fatherId, []);
        childrenByFather.get(p.fatherId).push(p);
      }
      if (p.spouseOf && byId.has(p.spouseOf)) {
        if (!spousesByPerson.has(p.spouseOf)) spousesByPerson.set(p.spouseOf, []);
        spousesByPerson.get(p.spouseOf).push(p);
      }
    }
    const roots = data.filter((p) => (!p.fatherId || !byId.has(p.fatherId)) && !p.spouseOf);
    return { roots, childrenByFather, spousesByPerson, stats: getTreeStats(data) };
  }, [data]);

  const handlePick = (id) => {
    onSelect(id, { open: true });
    dialogRef.current?.close();
  };

  return (
    <dialog ref={dialogRef} className="outline-dialog glass" aria-labelledby="outline-title">
      <header className="outline-header">
        <div>
          <h2 id="outline-title">{t("outlineTitle")}</h2>
          <p className="outline-stats">{t("outlineStats", stats)}</p>
        </div>
        <form method="dialog">
          <button type="submit" className="btn close-outline-btn" aria-label={t("close")}>
            ×
          </button>
        </form>
      </header>

      <div className="outline-body">
        <ul className="outline-list root-list">
          {roots.map((root) => (
            <OutlineBranch
              key={root.id}
              person={root}
              childrenByFather={childrenByFather}
              spousesByPerson={spousesByPerson}
              selectedId={selectedId}
              onPick={handlePick}
              depth={0}
            />
          ))}
        </ul>
      </div>
    </dialog>
  );
}
