import { useMemo, useRef, useState } from "react";
import { bestMatches, overallRank } from "@travelle/core";
import { PLAYABLE } from "../game/regions.ts";
import { useLocale } from "../i18n/index.tsx";

const fold = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/ı/g, "i")
    .toLowerCase()
    .trim();

interface Entry {
  id: string;
  name: string;
  /** The name in the language being played, folded: it ranks first. */
  own: string;
  /** Every language's name, folded, so any spelling finds the country. */
  keys: string[];
  /** Taken off the map by the player: found, but not a guess. */
  refused: boolean;
}

const MAX_SUGGESTIONS = 6;

export function SearchBar({
  disabled,
  busy = false,
  refused,
  taken,
  onGuess,
}: {
  /** The round is over: nothing more to type. */
  disabled: boolean;
  /**
   * A guess is being judged. The box stays focused and keeps what is typed —
   * a disabled input would drop focus, and the player would have to click
   * back into it after every guess.
   */
  busy?: boolean;
  /** Countries the player took off the map: shown when typed, never guessed. */
  refused: readonly string[];
  taken: readonly string[];
  /** "busy" leaves the box as it is, to try again once the last guess lands. */
  onGuess: (regionId: string) => string;
}): React.ReactElement {
  const { t, name, language } = useLocale();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Every country can be tried, whatever the endless map: one off it is
  // simply a wrong guess, and refusing it would give its continent away.
  const entries = useMemo<Entry[]>(() => {
    const off = new Set(refused);
    return PLAYABLE.map((region) => ({
      id: region.id,
      name: name(region.id),
      own: fold(name(region.id)),
      keys: [...new Set(Object.values(region.names).map(fold))],
      refused: off.has(region.id),
    }));
  }, [refused, name]);

  // A country the player took off the map is offered only when it matches
  // what was typed better than anything else does — first, and refused — so
  // Enter never turns "Russia" into "Rwanda" and costs a guess.
  const suggestions = useMemo(() => {
    const open = entries.filter((entry) => !taken.includes(entry.id));
    const needle = fold(query);
    const guessable = bestMatches(
      open.filter((entry) => !entry.refused),
      needle,
      (entry) => ({ own: entry.own, others: entry.keys, label: entry.name }),
      MAX_SUGGESTIONS,
      language,
    );
    const rank = (entry: Entry): number => overallRank(needle, entry.own, entry.keys) ?? Infinity;
    let off: Entry | null = null;
    for (const entry of open) {
      if (entry.refused && rank(entry) < (off ? rank(off) : Infinity)) off = entry;
    }
    if (!off || (guessable.length > 0 && rank(guessable[0]) <= rank(off))) return guessable;
    return [off, ...guessable.slice(0, MAX_SUGGESTIONS - 1)];
  }, [query, entries, taken, language]);

  const submit = (entry: Entry | undefined): void => {
    if (!entry || entry.refused || busy) return;
    if (onGuess(entry.id) === "busy") return;
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  };

  return (
    <div className="search">
      <input
        ref={inputRef}
        type="text"
        className="search__input"
        placeholder={disabled ? t("roundOver") : t("guessPlaceholder")}
        value={query}
        disabled={disabled}
        readOnly={busy}
        aria-busy={busy}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={t("guessLabel")}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((i) => Math.min(i + 1, suggestions.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            submit(suggestions[active]);
          } else if (event.key === "Escape") {
            setQuery("");
          }
        }}
      />
      {suggestions.length > 0 && (
        <ul className="search__list">
          {suggestions.map((entry, index) => (
            <li key={entry.id}>
              <button
                type="button"
                className={`search__option${index === active ? " is-active" : ""}${entry.refused ? " is-off" : ""}`}
                aria-disabled={entry.refused || undefined}
                // Keep focus in the box: a click on an option must not steal it.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => submit(entry)}
              >
                {entry.refused ? t("offMap", { country: entry.name }) : entry.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
