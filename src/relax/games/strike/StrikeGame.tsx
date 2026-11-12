/**
 * Inkstrike (#180): a brick-breaker roguelike. The ball is the hero, bricks
 * are the enemies. The rules live in `engine.ts`; this component runs the
 * loop, draws, takes input, and shows the loadout, the shop and the HUD.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { sprayParticles, stepParticles, type Particle } from "../../particles";
import type { GameProps } from "../../registry";
import { BOSS_EVERY, SKILLS, SLOTS, STATS, derive, type ItemId, type RelicId, type SkillId } from "./content";
import { createStepper, createWorld, deflect, deflectDir, drainEvents, type Ev, type World } from "./engine";
import { WORLD_H, WORLD_W } from "./field";
import { draw, readPalette, type Palette } from "./render";
import {
  buy,
  normalizeProfile,
  reachCheckpoint,
  rollOffers,
  startRooms,
  statPrice,
  toggleEquip,
  type Offer,
  type Profile,
  type Slot,
} from "./shop";
import "./strike.css";

/** A run between rooms: what is needed to carry on. Gold lives only here. */
type RunState = { seed: number; room: number; gold: number; hp: number; revived: boolean; start: number };
type Saved = { profile: Profile; run: RunState | null };
type Screen = "menu" | "room" | "shop" | "dead";
type Hud = { hp: number; focus: number; gold: number; cds: string };

function readSaved(raw: unknown): Saved {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<Saved>;
  const profile = normalizeProfile(s.profile);
  const r = s.run as Partial<RunState> | null | undefined;
  const ok = r != null && Number.isFinite(r.seed) && Number(r.room) >= 1 && Number.isFinite(r.gold) && Number(r.hp) >= 1;
  return {
    profile,
    run: ok
      ? {
          seed: Number(r.seed) >>> 0,
          room: Math.floor(Number(r.room)),
          gold: Math.max(0, Math.floor(Number(r.gold))),
          hp: Math.floor(Number(r.hp)),
          revived: r.revived === true,
          start: Math.max(1, Math.floor(Number(r.start) || 1)),
        }
      : null,
  };
}

type Ring = { x: number; y: number; r: number; start: number };
type Bolt = { pts: number[]; start: number };
type Floater = { x: number; y: number; text: string; color: keyof Palette; start: number };
type Effects = { rings: Ring[]; bolts: Bolt[]; floaters: Floater[]; particles: Particle<keyof Palette>[]; shake: number; flash: number };
const noEffects = (): Effects => ({ rings: [], bolts: [], floaters: [], particles: [], shake: 0, flash: 0 });

function feed(fx: Effects, events: Ev[], now: number): void {
  for (const e of events) {
    if (e.type === "explosion") {
      fx.rings.push({ x: e.x, y: e.y, r: e.r, start: now });
      fx.shake = Math.min(6, fx.shake + 2);
    } else if (e.type === "lightning") fx.bolts.push({ pts: e.pts, start: now });
    else if (e.type === "hit") fx.floaters.push({ x: e.x, y: e.y - 8, text: e.crit ? `${e.dmg}!` : String(e.dmg), color: e.crit ? "warn" : "text", start: now });
    else if (e.type === "hurt") {
      fx.floaters.push({ x: e.x, y: e.y - 10, text: `−${e.n}`, color: "danger", start: now });
      fx.flash = 1;
      fx.shake = Math.min(6, fx.shake + 3);
    } else if (e.type === "kill") sprayParticles(fx.particles, { x: e.x, y: e.y, count: 7, speed: 130, kind: "accent", cap: 160 });
    else if (e.type === "strike") fx.rings.push({ x: e.x + e.w / 2, y: WORLD_H / 2, r: WORLD_H / 2, start: now });
    else if (e.type === "deflect") fx.rings.push({ x: e.x, y: e.y, r: 18, start: now });
  }
  if (fx.rings.length > 24) fx.rings.splice(0, fx.rings.length - 24);
  if (fx.bolts.length > 16) fx.bolts.splice(0, fx.bolts.length - 16);
  if (fx.floaters.length > 30) fx.floaters.splice(0, fx.floaters.length - 30);
}

export default function StrikeGame({ paused, stats, saveProgress, reportResult, setStatus, celebrate }: GameProps) {
  const { t } = useTranslation();
  const initial = useMemo(() => readSaved(stats.progress), [stats.progress]);
  const profileRef = useRef<Profile>(initial.profile);
  // The game always opens on the loadout; a saved run is offered there and
  // resumes at the shop of the room it had cleared.
  const runRef = useRef<RunState | null>(initial.run);
  const worldRef = useRef<World | null>(null);
  const offersRef = useRef<Offer[]>([]);
  const [screen, setScreen] = useState<Screen>("menu");
  const [, setVersion] = useState(0);
  const [hud, setHud] = useState<Hud>({ hp: 0, focus: 0, gold: 0, cds: "" });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef<Palette | null>(null);
  const fxRef = useRef<Effects>(noEffects());
  const reported = useRef(false);
  const reducedMotion = useRef(
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true,
  );
  const refresh = () => setVersion((n) => n + 1);

  const persist = useCallback(() => {
    saveProgress({ profile: profileRef.current, run: runRef.current } satisfies Saved);
  }, [saveProgress]);

  const paint = useCallback(
    (now: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      const w = worldRef.current;
      if (!canvas || !ctx || !w) return;
      const dpr = window.devicePixelRatio || 1;
      const want = Math.round((canvas.clientWidth || WORLD_W) * dpr);
      if (canvas.width !== want) {
        canvas.width = want;
        canvas.height = Math.round((want * WORLD_H) / WORLD_W);
      }
      paletteRef.current ??= readPalette(canvas);
      const pal = paletteRef.current;
      const fx = fxRef.current;
      const still = reducedMotion.current;
      const auraOn = w.loadout.skills.includes("aura");
      draw(ctx, w, pal, canvas.width / WORLD_W, {
        bossName: (boss) => t(`relax.strike.boss.${boss}`),
        aura: auraOn ? 58 * (w.loadout.items.includes("lens") ? 1.5 : 1) : 0,
        shake: still ? 0 : fx.shake,
      });
      // Effects on top: lightning, blast rings, sparks, numbers.
      ctx.lineJoin = "round";
      for (const bolt of fx.bolts) {
        const k = (now - bolt.start) / 220;
        if (k >= 1) continue;
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < bolt.pts.length; i += 2) {
          // A fixed zigzag per segment: jagged without flickering.
          const x = bolt.pts[i]! + (i > 0 && i < bolt.pts.length - 2 ? ((i * 7) % 9) - 4 : 0);
          const y = bolt.pts[i + 1]!;
          if (i === 0) ctx.moveTo(x, y);
          else {
            const px = bolt.pts[i - 2]!;
            const py = bolt.pts[i - 1]!;
            ctx.lineTo((px + x) / 2 + ((i * 13) % 11) - 5, (py + y) / 2 + ((i * 5) % 9) - 4);
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }
      for (const ring of fx.rings) {
        const k = (now - ring.start) / 300;
        if (k >= 1) continue;
        ctx.globalAlpha = (1 - k) * 0.8;
        ctx.strokeStyle = pal.warn;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r * (still ? 1 : 0.35 + 0.65 * k), 0, Math.PI * 2);
        ctx.stroke();
      }
      if (!still) {
        for (const p of fx.particles) {
          ctx.globalAlpha = Math.max(0, p.life / p.max);
          ctx.fillStyle = pal[p.kind];
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        }
      }
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const f of fx.floaters) {
        const k = (now - f.start) / 600;
        if (k >= 1) continue;
        ctx.globalAlpha = 1 - k * k;
        ctx.fillStyle = pal[f.color];
        ctx.fillText(f.text, f.x, f.y - (still ? 0 : k * 14));
      }
      if (fx.flash > 0 && !still) {
        ctx.globalAlpha = fx.flash * 0.18;
        ctx.fillStyle = pal.danger;
        ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      }
      ctx.globalAlpha = 1;
    },
    [t],
  );

  const enterRoom = useCallback(
    (run: RunState) => {
      runRef.current = run;
      worldRef.current = createWorld(run.seed, run.room, profileRef.current.loadout, { hp: run.hp, revived: run.revived });
      fxRef.current = noEffects();
      reported.current = false;
      setScreen("room");
      requestAnimationFrame(() => {
        paint(performance.now());
        canvasRef.current?.focus();
      });
    },
    [paint],
  );

  const startRun = useCallback(
    (room: number) => {
      const profile = profileRef.current;
      enterRoom({
        seed: (Math.random() * 0xffffffff) >>> 0,
        room,
        gold: 0,
        hp: derive(profile.loadout).maxHp,
        revived: false,
        start: room,
      });
      persist();
    },
    [enterRoom, persist],
  );

  const roomCleared = useCallback(
    (w: World) => {
      const run = runRef.current!;
      const profile = profileRef.current;
      reachCheckpoint(profile, run.room);
      if (run.room % BOSS_EVERY === 0) celebrate();
      const next: RunState = {
        ...run,
        room: run.room + 1,
        gold: run.gold + w.gold,
        hp: Math.min(w.stats.maxHp, w.ball.hp + 1),
        revived: w.revived,
      };
      runRef.current = next;
      offersRef.current = rollOffers({ rng: (run.seed ^ Math.imul(run.room, 0x85ebca6b)) >>> 0 }, profile, run.room);
      persist();
      setScreen("shop");
    },
    [celebrate, persist],
  );

  const ballBroke = useCallback(() => {
    if (reported.current) return;
    reported.current = true;
    const run = runRef.current!;
    const profile = profileRef.current;
    profile.runs += 1;
    // The room the ball reached is the score; gold dies with the run.
    reportResult({ won: run.room > run.start, score: run.room });
    runRef.current = null;
    saveProgress({ profile, run: null } satisfies Saved);
    setScreen("dead");
  }, [reportResult, saveProgress]);

  // The loop: stops entirely while paused or away from a room.
  useEffect(() => {
    if (paused || screen !== "room") return;
    const advance = createStepper();
    let last = performance.now();
    let raf = 0;
    let hudAt = 0;
    const frame = () => {
      const now = performance.now();
      const w = worldRef.current;
      if (!w) return;
      const elapsed = Math.max(0, (now - last) / 1000);
      last = now;
      advance(w, elapsed);
      const fx = fxRef.current;
      feed(fx, drainEvents(w), now);
      const dt = Math.min(0.05, elapsed);
      fx.particles = stepParticles(fx.particles, dt, 320);
      fx.shake = fx.shake < 0.05 ? 0 : fx.shake * Math.exp(-dt * 14);
      fx.flash = Math.max(0, fx.flash - dt * 3);
      paint(now);
      if (now - hudAt > 90) {
        hudAt = now;
        const cds = w.loadout.skills.map((id) => Math.max(0, w.cds[id] ?? 0).toFixed(1)).join("|");
        setHud((h) =>
          h.hp === w.ball.hp && Math.abs(h.focus - w.ball.focus) < 0.05 && h.gold === w.gold && h.cds === cds
            ? h
            : { hp: w.ball.hp, focus: w.ball.focus, gold: w.gold, cds },
        );
      }
      if (w.phase === "cleared") {
        roomCleared(w);
        return;
      }
      if (w.phase === "dead") {
        ballBroke();
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [ballBroke, paint, paused, roomCleared, screen]);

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
  }, [paint, screen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || paused || screen !== "room") return;
      const target = e.target;
      if (target instanceof HTMLElement && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      const dir = (
        { arrowup: [0, -1], w: [0, -1], arrowright: [1, 0], d: [1, 0], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0] } as Record<
          string,
          [number, number]
        >
      )[e.key.toLowerCase()];
      if (!dir || !worldRef.current) return;
      e.preventDefault();
      deflectDir(worldRef.current, dir[0], dir[1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paused, screen]);

  const profile = profileRef.current;
  const run = runRef.current;
  const stat = derive(profile.loadout);
  const world = worldRef.current;

  useEffect(() => {
    setStatus(
      screen === "room" && world && run
        ? t("relax.strike.statusLine", { room: run.room, hp: hud.hp, max: stat.maxHp, gold: run.gold + hud.gold })
        : "",
    );
  });

  const nameOf = (slot: Slot, id: string) => t(`relax.strike.${slot === "skills" ? "skill" : slot === "items" ? "item" : "relic"}.${id}.name`);
  const descOf = (slot: Slot, id: string) => t(`relax.strike.${slot === "skills" ? "skill" : slot === "items" ? "item" : "relic"}.${id}.desc`);
  const statLine = t("relax.strike.statLine", {
    hp: stat.maxHp,
    power: stat.power,
    focus: stat.focusMax,
    crit: Math.round(stat.crit * 100),
  });

  // ---- loadout (start screen)
  if (screen === "menu") {
    const section = (slot: Slot, title: string) => {
      const owned = profile.owned[slot] as string[];
      const worn = profile.loadout[slot] as string[];
      return (
        <>
          <p className="sk-label">
            {title} · {worn.length}/{SLOTS[slot]}
          </p>
          {owned.length === 0 ? <p className="muted">{t("relax.strike.none")}</p> : null}
          <div className="sk-grid">
            {owned.map((id) => (
              <button
                key={id}
                type="button"
                className="btn sk-pick"
                aria-pressed={worn.includes(id)}
                onClick={() => {
                  toggleEquip(profile, slot, id as SkillId | ItemId | RelicId);
                  persist();
                  refresh();
                }}
              >
                <span className="sk-pick-name">{nameOf(slot, id)}</span>
                <span className="sk-pick-desc">{descOf(slot, id)}</span>
              </button>
            ))}
          </div>
        </>
      );
    };
    return (
      <div className="sk">
        <div className="sk-card sk-menu">
          <h3>{t("relax.strike.loadoutTitle")}</h3>
          <p>{statLine}</p>
          {section("skills", t("relax.strike.skills"))}
          {section("items", t("relax.strike.items"))}
          {section("relics", t("relax.strike.relics"))}
          <div className="sk-row">
            {run ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (run.room <= run.start) {
                    enterRoom(run);
                    return;
                  }
                  // Back to the shop of the room just cleared.
                  offersRef.current = rollOffers({ rng: (run.seed ^ Math.imul(run.room - 1, 0x85ebca6b)) >>> 0 }, profile, run.room - 1);
                  setScreen("shop");
                }}
              >
                {t("relax.strike.continueRun", { n: run.room, gold: run.gold })}
              </button>
            ) : null}
            {startRooms(profile).map((room) => (
              <button key={room} type="button" className={`btn${run || room > 1 ? "" : " btn-primary"}`} onClick={() => startRun(room)}>
                {t("relax.strike.startAt", { n: room })}
              </button>
            ))}
          </div>
          <p className="muted">{t("relax.strike.record", { best: profile.bestRoom, runs: profile.runs })}</p>
        </div>
      </div>
    );
  }

  const cds = hud.cds.split("|");
  // Between rooms the meters show what the run carries.
  const inRoom = screen === "room";
  const hpNow = inRoom ? hud.hp : (run?.hp ?? 0);
  const focusNow = inRoom ? hud.focus : stat.focusMax;
  const offerName = (o: Offer): string =>
    o.kind === "mend"
      ? t("relax.strike.mend")
      : o.kind === "stat"
        ? t("relax.strike.upgrade", { stat: t(`relax.strike.stat.${o.stat}`) })
        : nameOf(o.kind === "skill" ? "skills" : o.kind === "item" ? "items" : "relics", o.id);
  const offerDesc = (o: Offer): string =>
    o.kind === "mend"
      ? ""
      : o.kind === "stat"
        ? t(`relax.strike.statDesc.${o.stat}`)
        : descOf(o.kind === "skill" ? "skills" : o.kind === "item" ? "items" : "relics", o.id);
  const ownedAlready = (o: Offer): boolean =>
    (o.kind === "skill" && profile.owned.skills.includes(o.id)) ||
    (o.kind === "item" && profile.owned.items.includes(o.id)) ||
    (o.kind === "relic" && profile.owned.relics.includes(o.id));

  return (
    <div className="sk">
      <div className="sk-board">
        <canvas
          ref={canvasRef}
          className="sk-canvas"
          tabIndex={0}
          role="img"
          aria-label={t("relax.strike.canvasLabel", { room: run?.room ?? 1 })}
          onPointerDown={(e) => {
            const w = worldRef.current;
            if (!w || paused || screen !== "room") return;
            const rect = e.currentTarget.getBoundingClientRect();
            deflect(w, ((e.clientX - rect.left) / rect.width) * WORLD_W, ((e.clientY - rect.top) / rect.height) * WORLD_H);
          }}
        />
        {screen === "shop" && run ? (
          <div className="sk-overlay">
            <div className="sk-card" role="dialog" aria-label={t("relax.strike.shopTitle", { room: run.room - 1 })}>
              <h3>{t("relax.strike.shopTitle", { room: run.room - 1 })}</h3>
              <p>
                {t("relax.strike.goldLine", { n: run.gold })} · {t("relax.strike.hp")} {run.hp}/{stat.maxHp}
              </p>
              <div className="sk-list">
                {offersRef.current.map((offer, i) => {
                  const done = ownedAlready(offer);
                  return (
                    <button
                      key={i}
                      type="button"
                      className="btn sk-pick"
                      disabled={done || offer.price > run.gold || (offer.kind === "mend" && run.hp >= stat.maxHp)}
                      onClick={() => {
                        const purse = { gold: run.gold, hp: run.hp };
                        if (!buy(profile, purse, offer)) return;
                        runRef.current = { ...run, gold: purse.gold, hp: purse.hp };
                        // A stat can be bought again, at its new price.
                        if (offer.kind === "stat") offer.price = statPrice(profile.loadout.levels[offer.stat]);
                        persist();
                        refresh();
                      }}
                    >
                      <span className="sk-pick-name">
                        {offerName(offer)} — {done ? t("relax.strike.bought") : t("relax.strike.goldLine", { n: offer.price })}
                      </span>
                      {offerDesc(offer) ? <span className="sk-pick-desc">{offerDesc(offer)}</span> : null}
                    </button>
                  );
                })}
              </div>
              <p className="muted">{t("relax.strike.shopNote")}</p>
              <div className="sk-row">
                <button type="button" className="btn btn-primary" autoFocus onClick={() => enterRoom(run)}>
                  {t("relax.strike.nextRoom", { n: run.room })}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    worldRef.current = null;
                    setScreen("menu");
                  }}
                >
                  {t("relax.strike.toLoadout")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {screen === "dead" ? (
          <div className="sk-overlay">
            <div className="sk-card" role="dialog" aria-label={t("relax.strike.deadTitle", { room: world?.room ?? 1 })}>
              <h3>{t("relax.strike.deadTitle", { room: world?.room ?? 1 })}</h3>
              <p>{t("relax.strike.deadText")}</p>
              <p className="muted">{t("relax.strike.record", { best: profile.bestRoom, runs: profile.runs })}</p>
              <div className="sk-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  autoFocus
                  onClick={() => {
                    worldRef.current = null;
                    setScreen("menu");
                  }}
                >
                  {t("relax.strike.toLoadout")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="sk-side">
        <div className="sk-meter">
          <span>
            {t("relax.strike.hp")} {hpNow}/{stat.maxHp}
          </span>
          <progress className="sk-bar" max={stat.maxHp} value={hpNow} data-tone={hpNow <= stat.maxHp / 3 ? "low" : undefined} aria-hidden />
        </div>
        <div className="sk-meter">
          <span>
            {t("relax.strike.focus")} {Math.floor(focusNow)}/{stat.focusMax}
          </span>
          <progress className="sk-bar" max={stat.focusMax} value={focusNow} data-tone="focus" aria-hidden />
        </div>
        <p className="muted">{t("relax.strike.deflectHint")}</p>
        <p className="sk-label">{t("relax.strike.skills")}</p>
        <ul className="sk-list">
          {profile.loadout.skills.length === 0 ? <li className="muted">—</li> : null}
          {profile.loadout.skills.map((id, i) => (
            <li key={id} className="sk-skill" title={descOf("skills", id)}>
              <span>{nameOf("skills", id)}</span>
              <progress className="sk-bar" max={1} value={1 - Math.min(1, Number(cds[i] ?? 0) / Math.max(0.1, SKILLS[id].cd))} aria-hidden />
            </li>
          ))}
        </ul>
        <p className="sk-label">
          {t("relax.strike.items")} · {t("relax.strike.relics")}
        </p>
        <ul className="sk-chips">
          {profile.loadout.items.map((id) => (
            <li key={id} className="sk-chip" title={descOf("items", id)}>
              {nameOf("items", id)}
            </li>
          ))}
          {profile.loadout.relics.map((id) => (
            <li key={id} className="sk-chip" title={descOf("relics", id)}>
              {nameOf("relics", id)}
            </li>
          ))}
          {profile.loadout.items.length + profile.loadout.relics.length === 0 ? <li className="muted">—</li> : null}
        </ul>
        <p className="muted">{STATS.map((s) => `${t(`relax.strike.stat.${s}`)} +${profile.loadout.levels[s]}`).join(" · ")}</p>
      </div>
    </div>
  );
}
