import { useState } from "react";

/**
 * Resigning, with a second press to be sure. At a table of three or four it
 * is leaving: the one who goes drops out and the game goes on without them.
 */
export function GiveUp({ disabled, onConfirm, many = false }: { disabled: boolean; onConfirm: () => void; many?: boolean }): React.ReactElement {
  const [asking, setAsking] = useState(false);
  const label = many ? "Oyundan ayrıl" : "Pes et";
  const question = many ? "Oyundan ayrılmak istiyor musun?" : "Pes etmek istiyor musun?";
  if (!asking) {
    return (
      <button type="button" className={`button giveup${many ? " giveup--leave" : ""}`} disabled={disabled} onClick={() => setAsking(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 21V4M6 4h11l-2 4 2 4H6" />
        </svg>
        {label}
      </button>
    );
  }
  return (
    <div className="giveup giveup--asking" role="group" aria-label={question}>
      <p className="giveup__ask">
        {many
          ? "Oyundan ayrılmak istiyor musun? Oyun diğerleriyle sürer; sen masada kalanların arkasında sıralanırsın ve geri dönemezsin."
          : "Pes etmek istiyor musun? Oyun kaybedilmiş sayılır."}
      </p>
      <div className="giveup__row">
        <button type="button" className="button" onClick={() => setAsking(false)} autoFocus>
          Vazgeç
        </button>
        <button
          type="button"
          className="button button--danger"
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          {many ? "Ayrıl" : "Pes et"}
        </button>
      </div>
    </div>
  );
}
