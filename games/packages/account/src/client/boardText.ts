/**
 * The leaderboards' words, in the games' languages. The account's own sheet
 * is Turkish; these show inside a game, so they follow its language: the
 * page's <html lang>, which every game keeps current.
 */

type Forms = { one: string; other: string; few?: string; many?: string };

interface BoardText {
  askTitle: string;
  askBody: string;
  yes: string;
  no: string;
  notSaved: string;
  heading: string;
  tabs: Record<string, string>;
  day: string;
  week: string;
  loading: string;
  failed: string;
  retry: string;
  empty: string;
  players: Forms;
  you: string;
  notListed: string;
  wouldBe: string;
  join: string;
  signIn: string;
  signInButton: string;
  guesses: Forms;
  hints: Forms;
  lost: string;
  points: Forms;
  best: string;
  solved: string;
  won: string;
}

const tr: BoardText = {
  askTitle: "Sıralamalarda görünmek ister misin?",
  askBody: "Adın, resmin ve sonuçların oyunların sıralama tablolarında herkese görünür. Profilinden istediğin zaman değiştirebilirsin.",
  yes: "Evet, görüneyim",
  no: "Hayır",
  notSaved: "Kaydedilemedi. Yeniden dene.",
  heading: "Sıralama",
  tabs: {
    gunluk: "Bugün",
    "gunluk-zor": "Bugün · Zor",
    sonsuz: "Sonsuz",
    "sonsuz-zor": "Sonsuz · Zor",
    ikili: "1'e 1",
    masa: "Masa",
  },
  day: "Bugünün bulmacası",
  week: "Son 7 gün",
  loading: "Yükleniyor…",
  failed: "Sıralama yüklenemedi.",
  retry: "Yeniden dene",
  empty: "Henüz kimse yok. İlk sen ol.",
  players: { one: "{n} oyuncu", other: "{n} oyuncu" },
  you: "Sen",
  notListed: "Sıralamada görünmüyorsun.",
  wouldBe: "Katılsan {rank}. sırada olurdun.",
  join: "Katıl",
  signIn: "Sıralamada görünmek için giriş yap.",
  signInButton: "Giriş yap",
  guesses: { one: "{n} tahmin", other: "{n} tahmin" },
  hints: { one: "{n} ipucu", other: "{n} ipucu" },
  lost: "Bilemedi",
  points: { one: "{n} puan", other: "{n} puan" },
  best: "En iyi {n}",
  solved: "{wins}/{played} bildi",
  won: "{wins}/{played} kazandı",
};

const en: BoardText = {
  askTitle: "Show up on the leaderboards?",
  askBody: "Your name, picture and results appear on the games' leaderboards for everyone to see. You can change this any time in your profile.",
  yes: "Yes, show me",
  no: "No",
  notSaved: "Couldn't save that. Try again.",
  heading: "Leaderboard",
  tabs: {
    gunluk: "Today",
    "gunluk-zor": "Today · Hard",
    sonsuz: "Endless",
    "sonsuz-zor": "Endless · Hard",
    ikili: "1 vs 1",
    masa: "Table",
  },
  day: "Today's puzzle",
  week: "Last 7 days",
  loading: "Loading…",
  failed: "Couldn't load the leaderboard.",
  retry: "Try again",
  empty: "No one here yet. Be the first.",
  players: { one: "{n} player", other: "{n} players" },
  you: "You",
  notListed: "You're not on the leaderboard.",
  wouldBe: "You'd be #{rank}.",
  join: "Join",
  signIn: "Sign in to show up on the leaderboard.",
  signInButton: "Sign in",
  guesses: { one: "{n} guess", other: "{n} guesses" },
  hints: { one: "{n} hint", other: "{n} hints" },
  lost: "Not solved",
  points: { one: "{n} point", other: "{n} points" },
  best: "Best {n}",
  solved: "{wins}/{played} solved",
  won: "{wins}/{played} won",
};

const de: BoardText = {
  askTitle: "In den Bestenlisten erscheinen?",
  askBody: "Dein Name, dein Bild und deine Ergebnisse sind in den Bestenlisten der Spiele für alle sichtbar. Du kannst das jederzeit in deinem Profil ändern.",
  yes: "Ja, zeig mich",
  no: "Nein",
  notSaved: "Konnte nicht gespeichert werden. Versuch es noch einmal.",
  heading: "Bestenliste",
  tabs: {
    gunluk: "Heute",
    "gunluk-zor": "Heute · Schwer",
    sonsuz: "Endlos",
    "sonsuz-zor": "Endlos · Schwer",
    ikili: "1 gegen 1",
    masa: "Tisch",
  },
  day: "Das heutige Rätsel",
  week: "Letzte 7 Tage",
  loading: "Wird geladen…",
  failed: "Die Bestenliste konnte nicht geladen werden.",
  retry: "Erneut versuchen",
  empty: "Noch niemand da. Mach den Anfang.",
  players: { one: "{n} Person", other: "{n} Personen" },
  you: "Du",
  notListed: "Du stehst nicht in der Bestenliste.",
  wouldBe: "Du wärst auf Platz {rank}.",
  join: "Mitmachen",
  signIn: "Melde dich an, um in der Bestenliste zu stehen.",
  signInButton: "Anmelden",
  guesses: { one: "{n} Versuch", other: "{n} Versuche" },
  hints: { one: "{n} Tipp", other: "{n} Tipps" },
  lost: "Nicht gelöst",
  points: { one: "{n} Punkt", other: "{n} Punkte" },
  best: "Bestwert {n}",
  solved: "{wins}/{played} gelöst",
  won: "{wins}/{played} gewonnen",
};

const es: BoardText = {
  askTitle: "¿Quieres aparecer en las clasificaciones?",
  askBody: "Tu nombre, tu imagen y tus resultados aparecerán para todos en las clasificaciones de los juegos. Puedes cambiarlo cuando quieras en tu perfil.",
  yes: "Sí, mostrarme",
  no: "No",
  notSaved: "No se pudo guardar. Inténtalo de nuevo.",
  heading: "Clasificación",
  tabs: {
    gunluk: "Hoy",
    "gunluk-zor": "Hoy · Difícil",
    sonsuz: "Sin fin",
    "sonsuz-zor": "Sin fin · Difícil",
    ikili: "1 contra 1",
    masa: "Mesa",
  },
  day: "El reto de hoy",
  week: "Últimos 7 días",
  loading: "Cargando…",
  failed: "No se pudo cargar la clasificación.",
  retry: "Reintentar",
  empty: "Aún no hay nadie. Empieza tú.",
  players: { one: "{n} persona", other: "{n} personas" },
  you: "Tú",
  notListed: "No apareces en la clasificación.",
  wouldBe: "Estarías en el puesto {rank}.",
  join: "Unirme",
  signIn: "Inicia sesión para aparecer en la clasificación.",
  signInButton: "Iniciar sesión",
  guesses: { one: "{n} intento", other: "{n} intentos" },
  hints: { one: "{n} pista", other: "{n} pistas" },
  lost: "Sin resolver",
  points: { one: "{n} punto", other: "{n} puntos" },
  best: "Mejor: {n}",
  solved: "{wins}/{played} resueltos",
  won: "{wins}/{played} ganadas",
};

const fr: BoardText = {
  askTitle: "Apparaître dans les classements ?",
  askBody: "Votre nom, votre image et vos résultats seront visibles par tous dans les classements des jeux. Vous pouvez changer cela à tout moment dans votre profil.",
  yes: "Oui, m'afficher",
  no: "Non",
  notSaved: "Impossible d'enregistrer. Réessayez.",
  heading: "Classement",
  tabs: {
    gunluk: "Aujourd'hui",
    "gunluk-zor": "Aujourd'hui · Difficile",
    sonsuz: "Sans fin",
    "sonsuz-zor": "Sans fin · Difficile",
    ikili: "1 contre 1",
    masa: "Table",
  },
  day: "L'énigme du jour",
  week: "7 derniers jours",
  loading: "Chargement…",
  failed: "Impossible de charger le classement.",
  retry: "Réessayer",
  empty: "Personne pour l'instant. Lancez-vous.",
  players: { one: "{n} personne", other: "{n} personnes" },
  you: "Vous",
  notListed: "Vous n'apparaissez pas dans le classement.",
  wouldBe: "Vous seriez {rank}e.",
  join: "Participer",
  signIn: "Connectez-vous pour apparaître dans le classement.",
  signInButton: "Se connecter",
  guesses: { one: "{n} essai", other: "{n} essais" },
  hints: { one: "{n} indice", other: "{n} indices" },
  lost: "Non résolu",
  points: { one: "{n} point", other: "{n} points" },
  best: "Meilleur : {n}",
  solved: "{wins}/{played} résolues",
  won: "{wins}/{played} gagnées",
};

const ru: BoardText = {
  askTitle: "Показывать вас в рейтингах?",
  askBody: "Ваше имя, картинка и результаты будут видны всем в рейтингах игр. Это можно изменить в профиле в любой момент.",
  yes: "Да, показывать",
  no: "Нет",
  notSaved: "Не удалось сохранить. Попробуйте ещё раз.",
  heading: "Рейтинг",
  tabs: {
    gunluk: "Сегодня",
    "gunluk-zor": "Сегодня · Сложный",
    sonsuz: "Без конца",
    "sonsuz-zor": "Без конца · Сложный",
    ikili: "1 на 1",
    masa: "Стол",
  },
  day: "Сегодняшняя задача",
  week: "Последние 7 дней",
  loading: "Загрузка…",
  failed: "Не удалось загрузить рейтинг.",
  retry: "Повторить",
  empty: "Пока никого нет. Будьте первыми.",
  players: { one: "Игроков: {n}", other: "Игроков: {n}" },
  you: "Вы",
  notListed: "Вас нет в рейтинге.",
  wouldBe: "Вы были бы на {rank}-м месте.",
  join: "Участвовать",
  signIn: "Войдите, чтобы попасть в рейтинг.",
  signInButton: "Войти",
  guesses: { one: "{n} попытка", few: "{n} попытки", many: "{n} попыток", other: "{n} попытки" },
  hints: { one: "{n} подсказка", few: "{n} подсказки", many: "{n} подсказок", other: "{n} подсказки" },
  lost: "Не решено",
  points: { one: "{n} очко", few: "{n} очка", many: "{n} очков", other: "{n} очка" },
  best: "Лучший: {n}",
  solved: "решено {wins} из {played}",
  won: "побед {wins} из {played}",
};

const TEXTS: Record<string, BoardText> = { tr, en, de, es, fr, ru };

/** The page's language as the games set it, if there are words for it; English otherwise. */
export function pageLanguage(): string {
  const lang = (typeof document === "undefined" ? "" : document.documentElement.lang).slice(0, 2).toLowerCase();
  return lang in TEXTS ? lang : "en";
}

export const boardText = (lang: string): BoardText => TEXTS[lang] ?? en;

/** Fills a template's {names}. */
export const fill = (template: string, values: Record<string, string | number>): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

/** A count in the language's own plural form. */
export function count(lang: string, forms: Forms, n: number): string {
  const form = new Intl.PluralRules(lang).select(n) as keyof Forms;
  return fill(forms[form] ?? forms.other, { n: n.toLocaleString(lang) });
}
