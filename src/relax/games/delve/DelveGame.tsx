/**
 * Inkdelve (#179): a quick turn-based roguelite. The rules live in
 * `engine.ts`; this component handles input, animation, the HUD, the
 * choice screens and saving.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { dailySeed } from "../../daily";
import { sprayParticles, stepParticles, type Particle } from "../../particles";
import type { GameProps } from "../../registry";
import { localDayKey } from "../../stats";
import {
  KITS,
  LAST_FLOOR,
  MILESTONES,
  RELICS,
  availableKits,
  milestonesFor,
  relicPool,
  type Item,
  type KitId,
  type Milestone,
} from "./content";
import { act, drainFx, newRun, scoreOf, type Action, type Fx, type LogEntry, type Run, type Ware } from "./engine";
import { CELLS, W, xOf, yOf } from "./grid";
import { CELL, STILL, VIEW_H, VIEW_W, draw, readPalette, type Motion, type Palette } from "./render";
import "./delve.css";

type Meta = { unlocked: Milestone[]; runs: number; wins: number; bestDepth: number };
type Saved = { meta: Meta; run: Run | null; kit: KitId };

const STEP_MS = 130;
const FLASH_MS = 220;
const FLOAT_MS = 650;
const SAVE_EVERY_MS = 1500;

function readSaved(raw: unknown): Saved {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  const m = (s.meta && typeof s.meta === "object" ? s.meta : {}) as Partial<Meta>;
  const count = (v: unknown) => (Number.isFinite(v) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
  const unlocked = Array.isArray(m.unlocked) ? MILESTONES.filter((x) => m.unlocked!.includes(x)) : [];
  const run = s.run as Run | null | undefined;
  const runOk =
    run != null &&
    typeof run === "object" &&
    Array.isArray(run.tiles) &&
    run.tiles.length === CELLS &&
    run.player != null &&
    Array.isArray(run.enemies) &&
    (run.phase === "play" || run.phase === "reward" || run.phase === "shop" || run.phase === "shrine");
  return {
    meta: { unlocked, runs: count(m.runs), wins: count(m.wins), bestDepth: count(m.bestDepth) },
    run: runOk ? { ...run, fx: [] } : null,
    kit: KITS.some((k) => k.id === s.kit) ? (s.kit as KitId) : "wanderer",
  };
}

type Floater = { x: number; y: number; text: string; color: keyof Palette; start: number };
type Anim = {
  moves: Map<number, { fx: number; fy: number; tx: number; ty: number; start: number }>;
  flashes: Map<number, number>;
  floaters: Floater[];
  shots: { from: number; to: number; start: number }[];
  bursts: { cells: number[]; start: number }[];
  particles: Particle<"spark">[];
  until: number;
};
const newAnim = (): Anim => ({
  moves: new Map(),
  flashes: new Map(),
  floaters: [],
  shots: [],
  bursts: [],
  particles: [],
  until: 0,
});

function feed(anim: Anim, events: Fx[], now: number): void {
  for (const e of events) {
    if (e.type === "move") {
      const prev = anim.moves.get(e.id);
      // Two steps in one turn glide as one.
      const fresh = prev && prev.start === now;
      anim.moves.set(e.id, {
        fx: fresh ? prev.fx : xOf(e.from),
        fy: fresh ? prev.fy : yOf(e.from),
        tx: xOf(e.to),
        ty: yOf(e.to),
        start: now,
      });
    } else if (e.type === "hit") {
      anim.flashes.set(e.pos, now);
      anim.floaters.push({ x: xOf(e.pos), y: yOf(e.pos), text: `−${e.dmg}`, color: e.target === "player" ? "danger" : "text", start: now });
    } else if (e.type === "heal") {
      anim.floaters.push({ x: xOf(e.pos), y: yOf(e.pos), text: `+${e.n}`, color: "ok", start: now });
    } else if (e.type === "block") {
      anim.floaters.push({ x: xOf(e.pos), y: yOf(e.pos), text: "✕", color: "muted", start: now });
    } else if (e.type === "die") {
      sprayParticles(anim.particles, {
        x: (xOf(e.pos) + 0.5) * CELL,
        y: (yOf(e.pos) + 0.5) * CELL,
        count: 9,
        speed: 120,
        kind: "spark",
        cap: 120,
      });
    } else if (e.type === "shot") {
      anim.shots.push({ from: e.from, to: e.to, start: now });
    } else if (e.type === "burst") {
      anim.bursts.push({ cells: e.cells, start: now });
    }
  }
  if (events.length > 0) anim.until = now + FLOAT_MS;
}

export default function DelveGame({ paused, fresh, stats, saveProgress, reportResult, setStatus, celebrate }: GameProps) {
  const { t } = useTranslation();
  const initial = useMemo(() => readSaved(stats.progress), [stats.progress]);
  const metaRef = useRef<Meta>(initial.meta);
  // Restart from the frame goes back to the start screen; the run in
  // progress stays saved until a new one begins.
  const runRef = useRef<Run | null>(fresh ? null : initial.run);
  const resumable = useRef<Run | null>(fresh ? initial.run : null);
  const [kit, setKit] = useState<KitId>(initial.kit);
  const [, setVersion] = useState(0);
  const [gained, setGained] = useState<Milestone[]>([]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef<Palette | null>(null);
  const animRef = useRef<Anim>(newAnim());
  const rafRef = useRef(0);
  const lastSave = useRef(0);
  const saveTimer = useRef(0);
  const reported = useRef(false);
  const reducedMotion = useRef(
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
  );
  const run = runRef.current;
  const started = run != null;

  const paint = useCallback((now: number) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const cur = runRef.current;
    if (!canvas || !ctx || !cur) return;
    const dpr = window.devicePixelRatio || 1;
    const css = canvas.clientWidth || VIEW_W;
    const want = Math.round(css * dpr);
    if (canvas.width !== want) {
      canvas.width = want;
      canvas.height = want;
    }
    const scale = canvas.width / VIEW_W;
    paletteRef.current ??= readPalette(canvas);
    const pal = paletteRef.current;
    const anim = animRef.current;
    const still = reducedMotion.current;
    const motion: Motion = still
      ? STILL
      : {
          time: now / 1000,
          at: (id, pos) => {
            const m = anim.moves.get(id);
            if (!m) return { x: xOf(pos), y: yOf(pos) };
            const k = Math.max(0, Math.min(1, (now - m.start) / STEP_MS));
            if (k >= 1) return { x: xOf(pos), y: yOf(pos) };
            const ease = k * (2 - k);
            return { x: m.fx + (m.tx - m.fx) * ease, y: m.fy + (m.ty - m.fy) * ease };
          },
          flash: (pos) => {
            const start = anim.flashes.get(pos);
            return start == null ? 0 : Math.max(0, Math.min(1, 1 - (now - start) / FLASH_MS));
          },
        };
    draw(ctx, cur, pal, scale, motion);
    if (still) return;
    // Lines for shots, flashes for area attacks, sparks and numbers on top.
    ctx.lineWidth = 2;
    for (const s of anim.shots) {
      const k = (now - s.start) / 160;
      if (k >= 1) continue;
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = pal.text;
      ctx.beginPath();
      ctx.moveTo((xOf(s.from) + 0.5) * CELL, (yOf(s.from) + 0.5) * CELL);
      ctx.lineTo((xOf(s.to) + 0.5) * CELL, (yOf(s.to) + 0.5) * CELL);
      ctx.stroke();
    }
    for (const b of anim.bursts) {
      const k = (now - b.start) / 280;
      if (k >= 1) continue;
      ctx.globalAlpha = (1 - k) * 0.45;
      ctx.fillStyle = pal.warn;
      for (const c of b.cells) ctx.fillRect(xOf(c) * CELL, yOf(c) * CELL, CELL, CELL);
    }
    ctx.fillStyle = pal.text;
    for (const p of anim.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const f of anim.floaters) {
      const k = (now - f.start) / FLOAT_MS;
      if (k >= 1) continue;
      ctx.globalAlpha = 1 - k * k;
      ctx.fillStyle = pal[f.color];
      ctx.fillText(f.text, (f.x + 0.5) * CELL, (f.y + 0.2) * CELL - k * 16);
    }
    ctx.globalAlpha = 1;
  }, []);

  /** Animate until the last effect has finished, then stop entirely. */
  const animate = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    let last = performance.now();
    const frame = () => {
      // One clock for everything: effects are stamped with performance.now().
      const now = performance.now();
      const anim = animRef.current;
      anim.particles = stepParticles(anim.particles, Math.min(0.05, (now - last) / 1000), 300);
      last = now;
      paint(now);
      if (now < anim.until) rafRef.current = requestAnimationFrame(frame);
      else {
        anim.floaters = [];
        anim.shots = [];
        anim.bursts = [];
        anim.moves.clear();
      }
    };
    rafRef.current = requestAnimationFrame(frame);
  }, [paint]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  // Redraw on resize and when the theme changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const again = () => {
      paletteRef.current = null;
      paint(performance.now());
    };
    again();
    const ro = new ResizeObserver(again);
    ro.observe(canvas);
    const mo = new MutationObserver(again);
    mo.observe(document.documentElement, { attributes: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [paint, started]);

  const pendingSave = useRef<(() => void) | null>(null);
  const persist = useCallback(
    (immediate: boolean) => {
      const write = () => {
        pendingSave.current = null;
        lastSave.current = Date.now();
        const cur = runRef.current;
        const live = cur && cur.phase !== "dead" && cur.phase !== "won" ? { ...cur, fx: [] } : null;
        saveProgress({ meta: metaRef.current, run: live ?? resumable.current, kit } satisfies Saved);
      };
      window.clearTimeout(saveTimer.current);
      if (immediate || Date.now() - lastSave.current > SAVE_EVERY_MS) write();
      else {
        pendingSave.current = write;
        saveTimer.current = window.setTimeout(write, SAVE_EVERY_MS);
      }
    },
    [kit, saveProgress],
  );
  // Leaving the game writes whatever was still waiting to be saved.
  useEffect(
    () => () => {
      window.clearTimeout(saveTimer.current);
      pendingSave.current?.();
    },
    [],
  );

  const finish = useCallback(
    (cur: Run) => {
      if (reported.current) return;
      reported.current = true;
      const won = cur.phase === "won";
      const meta = metaRef.current;
      const earned = milestonesFor(cur.depth, won).filter((m) => !meta.unlocked.includes(m));
      metaRef.current = {
        unlocked: MILESTONES.filter((m) => meta.unlocked.includes(m) || earned.includes(m)),
        runs: meta.runs + 1,
        wins: meta.wins + (won ? 1 : 0),
        bestDepth: Math.max(meta.bestDepth, cur.depth),
      };
      setGained(earned);
      window.clearTimeout(saveTimer.current);
      pendingSave.current = null;
      reportResult({ won, score: scoreOf(cur) });
      // reportResult clears progress; unlocks must survive it.
      saveProgress({ meta: metaRef.current, run: null, kit } satisfies Saved);
      if (won) celebrate();
    },
    [celebrate, kit, reportResult, saveProgress],
  );

  const send = useCallback(
    (action: Action) => {
      const cur = runRef.current;
      if (!cur || paused) return;
      const depth = cur.depth;
      const before = cur.phase;
      const moved = act(cur, action);
      const events = drainFx(cur);
      if (!moved && events.length === 0 && action.t !== "move") return;
      if (!reducedMotion.current) {
        if (cur.depth !== depth) animRef.current = newAnim();
        feed(animRef.current, events, performance.now());
        animate();
      } else {
        paint(performance.now());
      }
      setVersion((n) => n + 1);
      if (cur.phase === "dead" || cur.phase === "won") finish(cur);
      else if (moved) persist(cur.depth !== depth || cur.phase !== before);
    },
    [animate, finish, paint, paused, persist],
  );

  const begin = useCallback(
    (daily: boolean) => {
      const chosen = availableKits(metaRef.current.unlocked).find((k) => k.id === kit) ?? KITS[0]!;
      const seed = daily ? dailySeed(localDayKey(), `delve:${chosen.id}`) : (Math.random() * 0xffffffff) >>> 0;
      runRef.current = newRun(seed, chosen, relicPool(metaRef.current.unlocked), daily);
      resumable.current = null;
      reported.current = false;
      animRef.current = newAnim();
      setGained([]);
      setVersion((n) => n + 1);
      persist(true);
      requestAnimationFrame(() => {
        paint(performance.now());
        canvasRef.current?.focus();
      });
    },
    [kit, paint, persist],
  );

  const resume = useCallback(() => {
    runRef.current = resumable.current;
    resumable.current = null;
    reported.current = false;
    setVersion((n) => n + 1);
    requestAnimationFrame(() => paint(performance.now()));
  }, [paint]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const cur = runRef.current;
      if (!cur) return;
      const k = e.key.toLowerCase();
      if (cur.phase === "reward" || cur.phase === "shop" || cur.phase === "shrine") {
        if (/^[1-3]$/.test(k)) send({ t: "pick", i: Number(k) - 1 });
        else if (k === "0") send({ t: "pick", i: -1 });
        else return;
        e.preventDefault();
        return;
      }
      if (cur.phase !== "play") return;
      const dir = { arrowup: 0, w: 0, arrowright: 1, d: 1, arrowdown: 2, s: 2, arrowleft: 3, a: 3 }[k];
      if (dir != null) send({ t: "move", d: dir });
      else if ((k === " " && !(target instanceof HTMLButtonElement)) || k === ".") send({ t: "wait" });
      else if (k === "1" || k === "2") send({ t: "use", slot: Number(k) - 1 });
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [send]);

  const name = useCallback(
    (ref: string): string => t(`relax.delve.${ref}`),
    [t],
  );
  const itemName = (item: Item): string => name(item.slot === "consumable" ? `item.${item.id}` : `${item.slot}.${item.id}`);
  const itemDesc = (item: Item): string =>
    name(item.slot === "consumable" ? `itemDesc.${item.id}` : `${item.slot}Desc.${item.id}`);
  const line = (entry: LogEntry): string => {
    const vars: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(entry.vars ?? {})) {
      vars[k] = typeof v === "string" && v.startsWith("$") ? name(v.slice(1)) : v;
    }
    return t(`relax.delve.log.${entry.key}`, vars);
  };

  useEffect(() => {
    setStatus(
      run
        ? t("relax.delve.statusLine", { floor: run.depth, last: LAST_FLOOR, hp: run.player.hp, max: run.player.maxHp, gold: run.player.gold })
        : "",
    );
  });

  // ---- start screen
  if (!run) {
    const meta = metaRef.current;
    return (
      <div className="dv">
        <div className="dv-card">
          <h3>{t("relax.delve.kitLabel")}</h3>
          <div className="dv-kits">
            {KITS.map((k) => {
              const locked = k.unlock != null && !meta.unlocked.includes(k.unlock);
              return (
                <button
                  key={k.id}
                  type="button"
                  className="btn dv-kit"
                  aria-pressed={kit === k.id}
                  disabled={locked}
                  onClick={() => setKit(k.id)}
                >
                  <span className="dv-choice-name">{name(`kit.${k.id}`)}</span>
                  <span className="dv-choice-desc">
                    {locked
                      ? t("relax.delve.locked", { how: name(`milestone.${k.unlock}`) })
                      : [name(`weapon.${k.weapon}`), ...k.items.filter(Boolean).map((i) => name(`item.${i}`))].join(" · ")}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="dv-row">
            {resumable.current ? (
              <button type="button" className="btn btn-primary" onClick={resume}>
                {t("relax.delve.continue")}
              </button>
            ) : null}
            <button type="button" className={`btn${resumable.current ? "" : " btn-primary"}`} onClick={() => begin(false)}>
              {t("relax.delve.newRun")}
            </button>
            <button type="button" className="btn" onClick={() => begin(true)}>
              {t("relax.delve.daily")}
            </button>
          </div>
          <p className="muted">
            {t("relax.delve.record", { runs: meta.runs, wins: meta.wins, best: meta.bestDepth })} ·{" "}
            {t("relax.delve.relicCount", { have: relicPool(meta.unlocked).length, all: RELICS.length })}
          </p>
        </div>
      </div>
    );
  }

  const p = run.player;
  const ended = run.phase === "dead" || run.phase === "won";
  const wareName = (ware: Ware): string =>
    ware.type === "heal" ? t("relax.delve.mend") : ware.type === "relic" ? name(`relic.${ware.id}.name`) : itemName(ware.item);
  const wareDesc = (ware: Ware): string =>
    ware.type === "heal" ? "" : ware.type === "relic" ? name(`relic.${ware.id}.desc`) : itemDesc(ware.item);
  const seen = run.enemies.filter((e) => run.visible[e.pos]);
  const boardLabel = t("relax.delve.boardLabel", {
    floor: run.depth,
    hp: p.hp,
    max: p.maxHp,
    enemies: seen.length > 0 ? seen.map((e) => name(`enemy.${e.kind}`)).join(", ") : t("relax.delve.nobody"),
  });

  return (
    <div className="dv">
      <div className="dv-board">
        <canvas
          ref={canvasRef}
          className="dv-canvas"
          tabIndex={0}
          role="img"
          aria-label={boardLabel}
          onPointerDown={(e) => {
            if (run.phase !== "play") return;
            const rect = e.currentTarget.getBoundingClientRect();
            const cx = Math.floor(((e.clientX - rect.left) / rect.width) * W);
            const cy = Math.floor(((e.clientY - rect.top) / rect.height) * (VIEW_H / CELL));
            const dx = cx - xOf(p.pos);
            const dy = cy - yOf(p.pos);
            if (dx === 0 && dy === 0) send({ t: "wait" });
            else if (Math.abs(dx) >= Math.abs(dy)) send({ t: "move", d: dx > 0 ? 1 : 3 });
            else send({ t: "move", d: dy > 0 ? 2 : 0 });
          }}
        />
        {run.phase === "reward" ? (
          <div className="dv-overlay">
            <div className="dv-card" role="dialog" aria-label={t("relax.delve.rewardTitle")}>
              <h3>{t("relax.delve.rewardTitle")}</h3>
              <ol className="dv-choices">
                {run.offer.map((id, i) => (
                  <li key={id}>
                    <button type="button" className="btn dv-choice" autoFocus={i === 0} onClick={() => send({ t: "pick", i })}>
                      <span className="dv-choice-name">
                        {i + 1}. {name(`relic.${id}.name`)}
                      </span>
                      <span className="dv-choice-desc">{name(`relic.${id}.desc`)}</span>
                    </button>
                  </li>
                ))}
              </ol>
              <div className="dv-row">
                <button type="button" className="btn btn-ghost" onClick={() => send({ t: "pick", i: -1 })}>
                  0. {t("relax.delve.skipHeal")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {run.phase === "shop" && run.shop ? (
          <div className="dv-overlay">
            <div className="dv-card" role="dialog" aria-label={t("relax.delve.shopTitle")}>
              <h3>
                {t("relax.delve.shopTitle")} · {t("relax.delve.gold", { n: p.gold })}
              </h3>
              <ol className="dv-choices">
                {run.shop.map((offer, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      className="btn dv-choice"
                      disabled={offer.sold || offer.price > p.gold}
                      onClick={() => send({ t: "pick", i })}
                    >
                      <span className="dv-choice-name">
                        {i + 1}. {wareName(offer.ware)} — {offer.sold ? t("relax.delve.sold") : t("relax.delve.gold", { n: offer.price })}
                      </span>
                      {wareDesc(offer.ware) ? <span className="dv-choice-desc">{wareDesc(offer.ware)}</span> : null}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="dv-row">
                <button type="button" className="btn btn-primary" autoFocus onClick={() => send({ t: "pick", i: -1 })}>
                  0. {t("relax.delve.leave")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {run.phase === "shrine" && run.offer[0] ? (
          <div className="dv-overlay">
            <div className="dv-card" role="dialog" aria-label={t("relax.delve.shrineTitle")}>
              <h3>{t("relax.delve.shrineTitle")}</h3>
              <p>{t("relax.delve.shrineText")}</p>
              <p>
                <strong>{name(`relic.${run.offer[0]}.name`)}</strong> — {name(`relic.${run.offer[0]}.desc`)}
              </p>
              <div className="dv-row">
                <button type="button" className="btn" onClick={() => send({ t: "pick", i: 0 })}>
                  1. {t("relax.delve.accept")}
                </button>
                <button type="button" className="btn btn-primary" autoFocus onClick={() => send({ t: "pick", i: -1 })}>
                  0. {t("relax.delve.decline")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {ended ? (
          <div className="dv-overlay">
            <div className="dv-card" role="dialog" aria-label={t("relax.delve.summary")}>
              <h3>{run.phase === "won" ? t("relax.delve.wonTitle") : t("relax.delve.deadTitle", { floor: run.depth })}</h3>
              {run.phase === "dead" && run.cause ? (
                <p>
                  {t("relax.delve.cause", {
                    who: name(run.cause in p.st ? `status.${run.cause}` : `enemy.${run.cause}`),
                  })}
                </p>
              ) : null}
              <p>{t("relax.delve.result", { score: scoreOf(run), kills: p.kills, turns: run.actions })}</p>
              <p className="muted">
                {[name(`weapon.${p.weapon}`), name(`armour.${p.armour}`), ...p.relics.map((id) => name(`relic.${id}.name`))].join(" · ")}
              </p>
              {gained.length > 0 ? (
                <p>{t("relax.delve.unlocked", { what: gained.map((m) => name(`milestone.${m}`)).join(", ") })}</p>
              ) : null}
              <div className="dv-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  autoFocus
                  onClick={() => {
                    runRef.current = null;
                    setVersion((n) => n + 1);
                  }}
                >
                  {t("relax.delve.again")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="dv-side">
        <div className="dv-hp">
          <span>
            {t("relax.delve.hp")} {p.hp}/{p.maxHp}
          </span>
          <progress className="dv-hp-bar" max={p.maxHp} value={p.hp} data-low={p.hp <= p.maxHp / 3 || undefined} aria-hidden />
        </div>
        <p className="dv-label">{t("relax.delve.gear")}</p>
        <ul className="dv-chips">
          <li className="dv-chip" title={name(`weaponDesc.${p.weapon}`)}>
            {name(`weapon.${p.weapon}`)}
          </li>
          <li className="dv-chip" title={name(`armourDesc.${p.armour}`)}>
            {name(`armour.${p.armour}`)}
          </li>
          {p.charm !== "none" ? (
            <li className="dv-chip" title={name(`charmDesc.${p.charm}`)}>
              {name(`charm.${p.charm}`)}
            </li>
          ) : null}
          {(["burning", "poisoned", "shielded"] as const)
            .filter((s) => p.st[s] > 0)
            .map((s) => (
              <li key={s} className="dv-chip">
                {name(`status.${s}`)}
              </li>
            ))}
        </ul>
        <div className="dv-items">
          {p.items.map((id, slot) => (
            <button
              key={slot}
              type="button"
              className="btn"
              disabled={!id || run.phase !== "play"}
              title={id ? name(`itemDesc.${id}`) : undefined}
              onClick={() => send({ t: "use", slot })}
            >
              {slot + 1}. {id ? name(`item.${id}`) : t("relax.delve.empty")}
            </button>
          ))}
          <button type="button" className="btn btn-ghost" disabled={run.phase !== "play"} onClick={() => send({ t: "wait" })}>
            {t("relax.delve.wait")}
          </button>
        </div>
        <p className="dv-label">{t("relax.delve.relics")}</p>
        <ul className="dv-chips">
          {p.relics.length === 0 ? <li className="muted">{t("relax.delve.noRelics")}</li> : null}
          {p.relics.map((id) => (
            <li key={id} className="dv-chip" title={name(`relic.${id}.desc`)}>
              {name(`relic.${id}.name`)}
            </li>
          ))}
        </ul>
        <p className="dv-label">{t("relax.delve.logTitle")}</p>
        <ol className="dv-log" aria-live="polite" aria-label={t("relax.delve.logTitle")}>
          {run.log.slice(-5).map((entry, i) => (
            <li key={`${run.actions}-${i}`}>{line(entry)}</li>
          ))}
        </ol>
      </div>
    </div>
  );
}
