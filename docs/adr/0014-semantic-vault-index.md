# ADR-0014: Semantic vault index (local embeddings)

## Status

Accepted (#110). Follow-ups: Related notes (#183), Search (#184).

## Context

Assist retrieval (`src/assist/vaultContext.ts`) and Related notes were purely lexical: a question worded differently from the note missed it. The app already ships `llama-server` (#72) and a verified model downloader (#71), so local embeddings need no new runtime.

## Decision

1. **Opt-in, per vault.** Vault setting `semanticIndex` (default off). Off means no model download, no index files, no behaviour change. Turning it off deletes the vault's index.
2. **Model:** Qwen3-Embedding-0.6B, Q8_0 GGUF (Apache-2.0, multilingual, covers all 12 UI languages, 1024 dims, last-token pooling). Catalog data in `src-tauri/catalog/embedding-models.json` (size + sha256 + license), stored with the other GGUFs under `~/.forgetmenote-app/models/llm/`. Downloaded only on an explicit click; can be deleted from Settings.
3. **Second server instance.** A separate `llama-server --embedding --pooling last` (`llama_server::EMBED`, own PID file) runs next to the Assist chat server. No model swapping, so chat never stalls during indexing.
4. **RAM guard: on demand + idle unload.** The embedding server starts only to index or answer a query and stops after 3 idle minutes. No hard RAM minimum; machines with ≤ 8 GB see a warning in Settings.
5. **Index location: `.forgetmenote/embeddings/`** (ADR-0003), never synced, a rebuildable cache:
   - `manifest.json` — format version, model id, dims; a mismatch wipes the index (model change ⇒ full rebuild).
   - `chunks.json` — content hash per note, `(path, line range)` per chunk. No note text is copied; query results read lines from the note on disk.
   - `vectors.f32` — L2-normalised `f32` rows. Brute-force cosine; no vector DB.
6. **What is indexed:** notes split by heading and paragraph (~300 tokens, hard cap 1500 chars). Frontmatter and every fenced block are skipped, so `tmn-lock` content (ciphertext only; plaintext never exists on disk) and code never enter the index.
7. **Incremental:** a sync embeds only notes whose content hash changed and drops deleted ones. The app runs it 30 s after the note corpus settles, and from Settings. Progress is checkpointed to disk every 64 notes and on cancel.
8. **Retrieval:** Assist fuses lexical and semantic hits by reciprocal-rank fusion (k = 60) within the existing 3000-char budget. Semantic hits never replace lexical search.

## Consequences

- Privacy: vectors partially reveal content, which is why the index never syncs and lives only on the machine that built it. Each device builds its own.
- Bundled llama.cpp `b11909` must keep serving `/v1/embeddings`; the real-model path is checked by hand (no model in CI).
- Android: not wired yet. It follows ADR-0013 when on-device engines land.
