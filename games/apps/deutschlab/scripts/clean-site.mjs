// The site's folder holds the game (oyun/) next to the frame: a build of the
// frame replaces only its own files, so the game stays where it is.
import { rmSync } from "node:fs";

const out = new URL("../../../../public/games/deutschlab/", import.meta.url);
for (const name of ["index.html", "assets", "aile.css"]) rmSync(new URL(name, out), { recursive: true, force: true });
