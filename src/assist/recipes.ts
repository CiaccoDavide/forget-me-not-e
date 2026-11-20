import type { TFunction } from "i18next";
import { readAssistRecipes, writeAssistRecipes } from "../vault/api";
import { CARD_DRAFT_PROMPT } from "./cardDrafts";

export type AssistRecipeMode = "selection" | "note";

export type AssistRecipe = {
  id: string;
  title: string;
  prompt: string;
  mode: AssistRecipeMode;
  /** Built-in recipes are not editable in Settings. */
  builtin?: boolean;
  /** Long generation: on phones it can wait for a charger (#187). */
  heavy?: boolean;
};

export type AssistRecipesFile = {
  version: number;
  recipes: AssistRecipe[];
};

/** Drafts `tmn-card` fences; its reply is shown as a card picker (#112). */
export const FLASHCARDS_RECIPE_ID = "flashcards";

const BUILTIN_IDS = new Set([
  "weekly-review",
  "meeting-actions",
  "eli5",
  "critique",
  FLASHCARDS_RECIPE_ID,
]);

/** Soft cap for note-mode body injected into a recipe prompt. */
export const RECIPE_NOTE_BODY_CAP = 12_000;

type BuiltinDef = {
  id: string;
  titleKey: string;
  prompt: string;
  mode: AssistRecipeMode;
  heavy?: boolean;
};

const BUILTIN_DEFS: BuiltinDef[] = [
  {
    id: "weekly-review",
    titleKey: "assist.recipeWeeklyReview",
    prompt:
      "Weekly review: list wins, open loops, and 3 priorities for next week. Be concise.",
    mode: "note",
    heavy: true,
  },
  {
    id: "meeting-actions",
    titleKey: "assist.recipeMeetingActions",
    prompt:
      "From these meeting notes, extract decisions and action items as a short checklist.",
    mode: "selection",
  },
  {
    id: "eli5",
    titleKey: "assist.recipeEli5",
    prompt: "Explain this simply, as if to a smart beginner. Keep it short.",
    mode: "selection",
  },
  {
    id: "critique",
    titleKey: "assist.recipeCritique",
    prompt:
      "Critique this text: strengths, risks, and one concrete improvement. Be direct.",
    mode: "selection",
  },
  {
    id: FLASHCARDS_RECIPE_ID,
    titleKey: "assist.recipeFlashcards",
    prompt: CARD_DRAFT_PROMPT,
    // Uses the selection when there is one, otherwise the whole note.
    mode: "note",
  },
];

export function builtinRecipes(t: TFunction): AssistRecipe[] {
  return BUILTIN_DEFS.map((d) => ({
    id: d.id,
    title: t(d.titleKey),
    prompt: d.prompt,
    mode: d.mode,
    builtin: true,
    ...(d.heavy ? { heavy: true } : {}),
  }));
}

export function isBuiltinRecipeId(id: string): boolean {
  return BUILTIN_IDS.has(id);
}

export function normalizeRecipeMode(mode: string | null | undefined): AssistRecipeMode {
  return mode?.trim().toLowerCase() === "selection" ? "selection" : "note";
}

export function sanitizeUserRecipes(
  recipes: AssistRecipe[] | null | undefined,
): AssistRecipe[] {
  if (!recipes?.length) return [];
  const seen = new Set<string>();
  const out: AssistRecipe[] = [];
  for (const raw of recipes) {
    const id = raw.id?.trim() ?? "";
    if (!id || isBuiltinRecipeId(id) || seen.has(id)) continue;
    seen.add(id);
    const title = raw.title?.trim() || id;
    const prompt = raw.prompt?.trim() ?? "";
    out.push({
      id,
      title,
      prompt,
      mode: normalizeRecipeMode(raw.mode),
    });
  }
  return out;
}

export function mergeRecipes(
  t: TFunction,
  userRecipes: AssistRecipe[],
): AssistRecipe[] {
  return [...builtinRecipes(t), ...sanitizeUserRecipes(userRecipes)];
}

export function newUserRecipeId(): string {
  return `user-${Date.now().toString(36)}`;
}

export function capRecipeBody(body: string, cap = RECIPE_NOTE_BODY_CAP): string {
  if (body.length <= cap) return body;
  return `${body.slice(0, cap)}\n\n[…]`;
}

export async function loadUserRecipes(): Promise<AssistRecipe[]> {
  const file = await readAssistRecipes();
  return sanitizeUserRecipes(
    file.recipes.map((r) => ({
      id: r.id,
      title: r.title,
      prompt: r.prompt,
      mode: normalizeRecipeMode(r.mode),
    })),
  );
}

export async function saveUserRecipes(recipes: AssistRecipe[]): Promise<void> {
  const cleaned = sanitizeUserRecipes(recipes);
  await writeAssistRecipes({ version: 1, recipes: cleaned });
}

export function parseRecipesImport(raw: unknown): AssistRecipe[] {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid recipes JSON");
  }
  const obj = raw as { version?: unknown; recipes?: unknown };
  if (obj.version != null && Number(obj.version) !== 1) {
    throw new Error("Unsupported recipes version");
  }
  if (!Array.isArray(obj.recipes)) {
    throw new Error("Missing recipes array");
  }
  return sanitizeUserRecipes(
    obj.recipes.map((r, i) => {
      const row = (r ?? {}) as Partial<AssistRecipe>;
      const id =
        typeof row.id === "string" && row.id.trim()
          ? row.id.trim()
          : `user-import-${Date.now().toString(36)}-${i}`;
      return {
        id: isBuiltinRecipeId(id) ? `user-${id}-${i}` : id,
        title: typeof row.title === "string" ? row.title : id,
        prompt: typeof row.prompt === "string" ? row.prompt : "",
        mode: normalizeRecipeMode(row.mode),
      };
    }),
  );
}
