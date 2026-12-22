import { useContext, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { LanguageContext, useT } from "../utils/i18n.js";
import { cx, formatBirthday, fullName, getInitials } from "../utils/person.js";
import { findRelationshipPath } from "../utils/path.js";
import "./DetailPanel.css";

function RelativeLink({ person, onSelect }) {
  if (!person) return null;
  return (
    <button type="button" className="clickable-relative" onClick={() => onSelect(person.id)}>
      {fullName(person)}
    </button>
  );
}

function InfoGroup({ title, children }) {
  return (
    <div className="info-group">
      <h4>{title}</h4>
      {children}
    </div>
  );
}

/** "Title (n)" with a list of links; hidden when empty. */
function RelativeList({ title, people, onSelect }) {
  if (!people.length) return null;
  return (
    <InfoGroup title={`${title} (${people.length})`}>
      <ul className="relative-list">
        {people.map((p) => (
          <li key={p.id}>
            <RelativeLink person={p} onSelect={onSelect} />
          </li>
        ))}
      </ul>
    </InfoGroup>
  );
}

/** "Label: A, B" line under a spouse. */
function InlineRelatives({ label, people, onSelect }) {
  if (!people.length) return null;
  return (
    <div className="spouse-relatives">
      <span className="spouse-relatives-label">{label}:</span>{" "}
      {people.map((p, i) => (
        <span key={p.id}>
          {i > 0 && ", "}
          <RelativeLink person={p} onSelect={onSelect} />
        </span>
      ))}
    </div>
  );
}

const VIA_KEY = {
  father: "relationFather",
  mother: "relationMother",
  child: "relationChild",
  spouse: "relationSpouse",
};

const SWIPE_CLOSE_THRESHOLD = 80;

export function DetailPanel({ data, node, relatives, onSelect, onClose, isOpen, homeId, homeName }) {
  const t = useT();
  const lang = useContext(LanguageContext);
  const panelRef = useRef(null);
  const dragStartY = useRef(null);
  const [copied, setCopied] = useState(false);

  const {
    spouseInfo,
    father,
    mother,
    grandparents,
    children,
    grandchildren,
    siblings,
    paternalCousins,
    maternalCousins,
    paternalUnclesAunts,
    maternalUnclesAunts,
    paternalLine,
    zhetiAta,
  } = relatives;

  const birthdayInfo = useMemo(() => formatBirthday(node.birthday, lang), [node.birthday, lang]);
  const zhetiAtaIds = useMemo(() => new Set(zhetiAta.map((p) => p.id)), [zhetiAta]);
  const relationPath = useMemo(
    () => (homeId && node.id !== homeId ? findRelationshipPath(data, homeId, node.id) : null),
    [data, homeId, node.id],
  );

  // Reset panel scroll and copied state whenever the selected person changes
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
    setCopied(false);
  }, [node.id]);

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${encodeURIComponent(node.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback for restricted clipboard contexts
      window.location.hash = `#${encodeURIComponent(node.id)}`;
    }
  };

  // Swipe-down gesture on the mobile bottom-sheet handle
  const onHandlePointerDown = (e) => {
    if (window.innerWidth >= 768) return;
    dragStartY.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer already cancelled
    }
  };

  const onHandlePointerMove = (e) => {
    if (dragStartY.current === null || !panelRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartY.current);
    panelRef.current.style.transition = "none";
    panelRef.current.style.translate = `0 ${dy}px`;
  };

  const onHandlePointerUp = (e) => {
    if (dragStartY.current === null || !panelRef.current) return;
    const dy = Math.max(0, e.clientY - dragStartY.current);
    dragStartY.current = null;
    panelRef.current.style.transition = "";
    panelRef.current.style.translate = "";
    if (dy > SWIPE_CLOSE_THRESHOLD) onClose();
  };

  // Reversed so the oldest ancestor sits first in the lineage breadcrumb
  const lineageBreadcrumb = useMemo(() => [...paternalLine].reverse(), [paternalLine]);

  return (
    <aside ref={panelRef} className={cx("detail-panel glass", isOpen && "open")} aria-label={t("detailsTitle")}>
      <div
        className="panel-handle"
        aria-hidden="true"
        onPointerDown={onHandlePointerDown}
        onPointerMove={onHandlePointerMove}
        onPointerUp={onHandlePointerUp}
        onPointerCancel={onHandlePointerUp}
      ></div>
      <button type="button" className="close-btn btn" onClick={onClose} aria-label={t("close")}>
        ×
      </button>

      <div className="panel-header">
        <div className={cx("panel-avatar", node.gender === "female" && "female")}>{getInitials(node)}</div>
        <h2>{fullName(node)}</h2>
        <div className="panel-actions">
          <button type="button" className="btn panel-action-btn" onClick={copyLink}>
            {copied ? t("linkCopied") : t("copyLink")}
          </button>
          {homeId && node.id !== homeId && (
            <button type="button" className="btn panel-action-btn" onClick={() => onSelect(homeId, { open: true })}>
              {t("home")}
            </button>
          )}
        </div>
      </div>

      <div className="panel-content">
        {relationPath && relationPath.length > 1 && (
          <InfoGroup title={t("relationPath", { name: homeName })}>
            <ol className="lineage-trail">
              {relationPath.map((step, i) => (
                <li key={`${step.person.id}-${i}`}>
                  {i > 0 && (
                    <span className="trail-via" aria-hidden="true">
                      →{" "}
                    </span>
                  )}
                  <button
                    type="button"
                    className={cx("clickable-relative", step.person.id === node.id && "current-step")}
                    onClick={() => onSelect(step.person.id)}
                  >
                    {step.person.name}
                  </button>
                  {step.via && <span className="trail-role"> ({t(VIA_KEY[step.via])})</span>}
                </li>
              ))}
            </ol>
          </InfoGroup>
        )}

        {birthdayInfo && (
          <InfoGroup title={birthdayInfo.isFullDate ? t("bornDate") : t("born")}>
            <p>{birthdayInfo.text}</p>
          </InfoGroup>
        )}

        <InfoGroup title={t("gender")}>
          <p>{node.gender === "female" ? t("female") : t("male")}</p>
        </InfoGroup>

        {lineageBreadcrumb.length > 0 && (
          <InfoGroup title={`${t("lineage")} · ${t("zhetiAta")}`}>
            <ol className="lineage-trail">
              {lineageBreadcrumb.map((anc, i) => {
                const isZheti = zhetiAtaIds.has(anc.id);
                const genFromFocal = lineageBreadcrumb.length - i;
                return (
                  <li key={anc.id}>
                    {i > 0 && (
                      <span className="trail-via" aria-hidden="true">
                        →{" "}
                      </span>
                    )}
                    <button
                      type="button"
                      className={cx("clickable-relative", isZheti && "zheti-ata-link")}
                      onClick={() => onSelect(anc.id)}
                    >
                      {anc.name}
                      {isZheti && <span className="trail-gen">{genFromFocal}</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
          </InfoGroup>
        )}

        <RelativeList title={t("grandparents")} people={grandparents} onSelect={onSelect} />

        {father && (
          <InfoGroup title={t("father")}>
            <p>
              <RelativeLink person={father} onSelect={onSelect} />
            </p>
          </InfoGroup>
        )}

        {mother && (
          <InfoGroup title={t("mother")}>
            <p>
              <RelativeLink person={mother} onSelect={onSelect} />
            </p>
          </InfoGroup>
        )}

        <RelativeList title={t("paternalUnclesAunts")} people={paternalUnclesAunts} onSelect={onSelect} />
        <RelativeList title={t("maternalUnclesAunts")} people={maternalUnclesAunts} onSelect={onSelect} />
        <RelativeList title={t("siblings")} people={siblings} onSelect={onSelect} />
        <RelativeList title={t("paternalCousins")} people={paternalCousins} onSelect={onSelect} />
        <RelativeList title={t("maternalCousins")} people={maternalCousins} onSelect={onSelect} />

        {spouseInfo.length > 0 && (
          <InfoGroup title={t("spouse")}>
            <ul className="relative-list">
              {spouseInfo.map(({ spouse, parents, siblings }) => (
                <li key={spouse.id} className="spouse-item">
                  <RelativeLink person={spouse} onSelect={onSelect} />
                  <InlineRelatives label={t("spouseParents")} people={parents} onSelect={onSelect} />
                  <InlineRelatives label={t("spouseSiblings")} people={siblings} onSelect={onSelect} />
                </li>
              ))}
            </ul>
          </InfoGroup>
        )}

        <RelativeList title={t("children")} people={children} onSelect={onSelect} />
        <RelativeList title={t("grandchildren")} people={grandchildren} onSelect={onSelect} />

        {node.notes && (
          <InfoGroup title={t("notes")}>
            <p className="notes-text">{node.notes}</p>
          </InfoGroup>
        )}
      </div>
    </aside>
  );
}
