import { avatarSrc } from "@akinozgen/account/client";
import { hueOf, initials } from "../game/names.ts";

type Size = "sm" | "md" | "lg";

/**
 * A player's badge: the picture their account picked, or else two letters of
 * their name on a colour of its own. Without a name, an empty seat.
 */
export function Monogram({ name, avatar, size = "md" }: { name: string | null; avatar?: string | null; size?: Size }): React.ReactElement {
  if (!name) {
    return (
      <span className={`monogram monogram--${size} monogram--empty`} aria-hidden="true">
        ?
      </span>
    );
  }
  const picture = avatarSrc(avatar);
  if (picture) return <img className={`monogram monogram--${size} monogram--pic`} src={picture} alt="" aria-hidden="true" draggable={false} />;
  return (
    <span className={`monogram monogram--${size}`} style={{ "--hue": hueOf(name) } as React.CSSProperties} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/** Several players' badges, overlapping: the others at a table of three or four. */
export function MonogramStack({
  names,
  avatars,
  size = "md",
}: {
  names: readonly (string | null)[];
  /** Each one's picture, in the same order; missing for the letters. */
  avatars?: readonly (string | null | undefined)[];
  size?: "sm" | "md";
}): React.ReactElement {
  return (
    <span className={`monograms monograms--${size}`} aria-hidden="true">
      {names.map((name, i) => (
        <Monogram key={i} name={name} avatar={avatars?.[i]} size="sm" />
      ))}
    </span>
  );
}
