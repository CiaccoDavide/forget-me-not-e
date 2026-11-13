/**
 * Run: npx vite-node src/tts/normalizeSpeech.selftest.ts
 * Spoken-form rewrites so the offline engine never drops digits or symbols.
 */
import { cardinalWords, normalizeForSpeech } from "./normalizeSpeech";

function eq(actual: string, expected: string) {
  if (actual !== expected) {
    throw new Error(`expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

eq(cardinalWords("0"), "zero");
eq(cardinalWords("13"), "thirteen");
eq(cardinalWords("42"), "forty-two");
eq(cardinalWords("100"), "one hundred");
eq(cardinalWords("1234"), "one thousand two hundred thirty-four");
eq(cardinalWords("1000000"), "one million");

// Years, ordinals, decimals, plain numbers.
eq(normalizeForSpeech("In 2026 it grew."), "In twenty twenty-six it grew.");
eq(normalizeForSpeech("Back in 2005."), "Back in two thousand five.");
eq(normalizeForSpeech("The 3rd and 21st."), "The third and twenty-first.");
eq(normalizeForSpeech("Pi is 3.14."), "Pi is three point one four.");
eq(normalizeForSpeech("I have 12 cats and 1,500 fish."), "I have twelve cats and one thousand five hundred fish.");
eq(normalizeForSpeech("Pages 10-20"), "Pages ten to twenty");

// Percent, money, symbols.
eq(normalizeForSpeech("Up 50% today"), "Up fifty percent today");
eq(normalizeForSpeech("It costs $5"), "It costs five dollars");
eq(normalizeForSpeech("It costs $5.50"), "It costs five dollars and fifty cents");
eq(normalizeForSpeech("R&D"), "R and D");
eq(normalizeForSpeech("1 + 1 = 2"), "one plus one equals two");
eq(normalizeForSpeech("A → B"), "A to B");
eq(normalizeForSpeech("TCP/IP"), "TCP slash IP");
eq(normalizeForSpeech("Meet at 10:30"), "Meet at ten thirty");
eq(normalizeForSpeech("It was -5 outside"), "It was minus five outside");

// Dates, URLs, emails.
eq(normalizeForSpeech("On 2026-11-13."), "On November thirteenth, twenty twenty-six.");
eq(normalizeForSpeech("See https://www.example.com/a/b?x=1 now"), "See link to example dot com now");
eq(normalizeForSpeech("Mail me@site.org please"), "Mail me at site dot org please");

// Emoji and markup noise are removed; plain punctuation survives.
eq(normalizeForSpeech("Great job 🎉🎉!"), "Great job!");
eq(normalizeForSpeech("snake_case and camelCase"), "snake case and camel Case");
eq(normalizeForSpeech("Wait... what?"), "Wait. what?");

// Non-English text: numbers and symbols are left alone (no English words injected).
eq(normalizeForSpeech("Il 50% è 12", "it"), "Il 50% è 12");

console.log("normalizeSpeech.selftest: ok");
