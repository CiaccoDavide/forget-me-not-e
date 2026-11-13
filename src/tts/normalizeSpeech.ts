/**
 * Spoken-form normalization for Read aloud.
 *
 * The offline engine (sherpa-onnx + Piper) silently drops anything its
 * lexicon does not know — digits, `%`, `&`, `$`, URLs, emoji. Rewriting those
 * into plain words before synthesis keeps them audible. Pure: no Tauri/DOM.
 *
 * Numbers and symbols are only rewritten for English (or unknown language);
 * other languages only get emoji and markup noise removed, so we never read
 * an Italian "50%" with English words.
 */

const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight",
  "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen",
  "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = [
  "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty",
  "ninety",
];
const SCALES = ["", "thousand", "million", "billion", "trillion"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
];

function below1000(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h) parts.push(`${ONES[h]} hundred`);
  if (r) {
    if (r < 20) parts.push(ONES[r]!);
    else {
      const t = TENS[Math.floor(r / 10)]!;
      parts.push(r % 10 ? `${t}-${ONES[r % 10]}` : t);
    }
  }
  return parts.join(" ");
}

/** Cardinal words for a non-negative integer string (digits only). */
export function cardinalWords(digits: string): string {
  const clean = digits.replace(/^0+(?=\d)/, "");
  if (clean.length > 15) {
    return [...clean].map((d) => ONES[Number(d)]).join(" ");
  }
  let n = Number(clean);
  if (n === 0) return "zero";
  const groups: string[] = [];
  for (let i = 0; n > 0; i++) {
    const chunk = n % 1000;
    n = Math.floor(n / 1000);
    if (chunk) groups.unshift(`${below1000(chunk)}${SCALES[i] ? ` ${SCALES[i]}` : ""}`);
  }
  return groups.join(" ");
}

function ordinalWords(digits: string): string {
  const words = cardinalWords(digits);
  const irregular: Record<string, string> = {
    one: "first", two: "second", three: "third", five: "fifth", eight: "eighth",
    nine: "ninth", twelve: "twelfth",
  };
  const m = /^(.*?)([a-z]+)$/.exec(words);
  if (!m) return words;
  const [, head, last] = m;
  if (irregular[last!]) return `${head}${irregular[last!]}`;
  if (last!.endsWith("y")) return `${head}${last!.slice(0, -1)}ieth`;
  return `${head}${last}th`;
}

function yearWords(year: number): string {
  if (year >= 2000 && year <= 2009) {
    return year === 2000 ? "two thousand" : `two thousand ${ONES[year - 2000]}`;
  }
  const hi = Math.floor(year / 100);
  const lo = year % 100;
  const first = cardinalWords(String(hi));
  if (lo === 0) return `${first} hundred`;
  if (lo < 10) return `${first} oh ${ONES[lo]}`;
  return `${first} ${cardinalWords(String(lo))}`;
}

function decimalWords(int: string, frac: string): string {
  return `${cardinalWords(int)} point ${[...frac].map((d) => ONES[Number(d)]).join(" ")}`;
}

const CURRENCY: Record<string, [string, string, string]> = {
  $: ["dollar", "dollars", "cents"],
  "€": ["euro", "euros", "cents"],
  "£": ["pound", "pounds", "pence"],
};

function moneyWords(sym: string, amount: string, suffix: string | undefined): string {
  const [one, many, minor] = CURRENCY[sym]!;
  const [int, frac = ""] = amount.replace(/,/g, "").split(".");
  const scale = suffix
    ? { k: "thousand", m: "million", bn: "billion" }[suffix.trim().toLowerCase()] ??
      suffix.trim().toLowerCase()
    : "";
  if (scale) {
    const num = frac ? decimalWords(int!, frac) : cardinalWords(int!);
    return `${num} ${scale} ${many}`;
  }
  const major = `${cardinalWords(int!)} ${int === "1" ? one : many}`;
  if (frac.length === 2 && frac !== "00") {
    return `${major} and ${cardinalWords(frac)} ${minor}`;
  }
  return major;
}

/** Remove emoji, joiners and variation selectors the engine cannot voice. */
function stripPictographs(text: string): string {
  return text.replace(
    /\p{Extended_Pictographic}|\p{Regional_Indicator}|‍|︎|️|⃣/gu,
    " ",
  );
}

function speakUrls(text: string, english: boolean): string {
  const host = (u: string) => u.replace(/^www\./i, "");
  const dotted = (h: string) => (english ? h.replace(/\./g, " dot ") : h.replace(/\./g, " "));
  return text
    .replace(/\bhttps?:\/\/([^\s/?#)>\]]+)[^\s)>\]]*/gi, (_m, h: string) =>
      english ? `link to ${dotted(host(h))}` : dotted(host(h)),
    )
    .replace(/\b([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)\b/g, (_m, user: string, h: string) =>
      english ? `${user} at ${dotted(h)}` : `${user} ${dotted(h)}`,
    );
}

function englishRewrites(text: string): string {
  let s = text;

  // ISO dates 2026-11-13 → "November thirteenth, twenty twenty-six".
  s = s.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y: string, mo: string, d: string) => {
    const month = MONTHS[Number(mo) - 1];
    const day = Number(d);
    if (!month || day < 1 || day > 31) return m;
    return `${month} ${ordinalWords(String(day))}, ${yearWords(Number(y))}`;
  });

  // Clock times 10:30 → "ten thirty".
  s = s.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_m, h: string, mi: string) => {
    const hour = cardinalWords(h);
    if (mi === "00") return `${hour} o'clock`;
    if (mi[0] === "0") return `${hour} oh ${ONES[Number(mi)]}`;
    return `${hour} ${cardinalWords(mi)}`;
  });

  // Money: $5, $1,200.50, €3m, £2bn.
  s = s.replace(
    /([$€£])\s?(\d[\d,]*(?:\.\d+)?)(\s?(?:bn|k|m)\b)?/gi,
    (_m, sym: string, amt: string, suf?: string) => moneyWords(sym, amt, suf),
  );

  // Percentages 12.5% / 50 %.
  s = s.replace(/(\d[\d,]*)(?:\.(\d+))?\s?%/g, (_m, i: string, f?: string) =>
    `${f ? decimalWords(i.replace(/,/g, ""), f) : cardinalWords(i.replace(/,/g, ""))} percent`,
  );

  // Degrees 21° / 21°C.
  s = s.replace(/(\d)\s?°\s?([CF])?/g, (_m, d: string, u?: string) =>
    `${d} degrees${u ? ` ${u === "C" ? "Celsius" : "Fahrenheit"}` : ""}`,
  );

  // Ordinals 1st 22nd 103rd.
  s = s.replace(/\b(\d+)(?:st|nd|rd|th)\b/gi, (_m, n: string) => ordinalWords(n));

  // Ranges 10-20 / 10–20 (after dates, so ISO dates are already words).
  s = s.replace(/(\d)\s?[–—-]\s?(?=\d)/g, "$1 to ");

  // Years: standalone 4-digit 1100–2099 not part of a decimal or list.
  s = s.replace(/(?<![\d.,])(1[1-9]\d{2}|20\d{2})(?![\d]|[.,]\d)/g, (_m, y: string) =>
    yearWords(Number(y)),
  );

  // Decimals 3.14 → "three point one four".
  s = s.replace(/(\d[\d,]*)\.(\d+)/g, (_m, i: string, f: string) =>
    decimalWords(i.replace(/,/g, ""), f),
  );

  // Remaining integers (thousands separators removed first).
  s = s.replace(/\d{1,3}(?:,\d{3})+(?!\d)/g, (m) => m.replace(/,/g, ""));
  s = s.replace(/(^|[\s(])-(?=\d)/g, "$1minus ");
  s = s.replace(/\d+/g, (m) => cardinalWords(m));

  // Symbols with a spoken form.
  s = s
    .replace(/\s*&\s*/g, " and ")
    .replace(/\s*\+\s*/g, " plus ")
    .replace(/\s*[=＝]\s*/g, " equals ")
    .replace(/\s*≠\s*/g, " is not equal to ")
    .replace(/\s*≈\s*/g, " is about ")
    .replace(/\s*≤\s*/g, " is at most ")
    .replace(/\s*≥\s*/g, " is at least ")
    .replace(/\s*(?:→|->|=>|⇒)\s*/g, " to ")
    .replace(/\s*(?:←|<-|⇐)\s*/g, " from ")
    .replace(/\s*[×✕]\s*/g, " times ")
    .replace(/\s*÷\s*/g, " divided by ")
    .replace(/\s+<\s+/g, " less than ")
    .replace(/\s+>\s+/g, " greater than ")
    .replace(/(?<=[A-Za-z])@(?=[A-Za-z])/g, " at ")
    .replace(/(^|\s)@(?=[A-Za-z])/g, "$1at ")
    .replace(/#(?=\d)/g, "number ")
    .replace(/#/g, " hash ")
    .replace(/%/g, " percent ")
    .replace(/(?<=\w)\/(?=\w)/g, " slash ")
    .replace(/~(?=\s?\w)/g, "about ");
  return s;
}

export function normalizeForSpeech(text: string, lang?: string): string {
  const english = !lang || /^en(?:[-_]|$)/i.test(lang);
  let s = stripPictographs(text);
  s = speakUrls(s, english);
  if (english) s = englishRewrites(s);

  // Markup and glyph noise with no spoken form, in every language.
  s = s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/(?<=\w)_+(?=\w)/g, " ")
    .replace(/[…]/g, ".")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/[*^`|\\{}[\]<>~_=]+/g, " ");
  return s
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/([,.;:!?])\1+/g, "$1")
    .trim();
}
