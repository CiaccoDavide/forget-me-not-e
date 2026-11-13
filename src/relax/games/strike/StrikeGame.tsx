/**
 * Inkstrike (#180): a brick-breaker roguelike. The ball is the hero, bricks
 * are the enemies. The rules live in `engine.ts`; this component runs the
 * loop, draws, takes input, and shows the loadout, the shop and the HUD.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { sprayParticles, stepParticles, type Particle } from "../../particles";
import type { GameProps } from "../../registry";
import {
  BOSS_EVERY,
  ROOM_KINDS,
  SKILLS,
  STATS,
  derive,
  nextSlotRoom,
  slotsFor,
  type BrickKind,
  type ItemId,
  type RelicId,
  type SkillId,
  type StatId,
} from "./content";
import { createStepper, createWorld, deflect, deflectDir, drainEvents, type Ev, type World } from "./engine";
import { BRICK_H, BRICK_W, WORLD_H, WORLD_W } from "./field";
import { draw, drawBrickIcon, readPalette, type Palette } from "./render";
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

type LegendKind = BrickKind | "bumper";

/** A brick of one kind, drawn the way the field draws it. */
function BrickIcon({ kind }: { kind: LegendKind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = BRICK_W * dpr;
    canvas.height = BRICK_H * dpr;
    drawBrickIcon(ctx, kind, readPalette(canvas), dpr);
  }, [kind]);
  return <canvas ref={ref} className="sk-legend-icon" aria-hidden />;
}

/** The kinds worth explaining in a room: everything but plain bricks. */
function legendOf(w: World): LegendKind[] {
  const out: LegendKind[] = ROOM_KINDS.filter((k) => k !== "plain" && w.bricks.some((b) => b.kind === k));
  if (w.bumpers.length > 0) out.push("bumper");
  return out;
}

/** What a stat upgrade changes, as "now → after". */
function statStep(profile: Profile, stat: StatId): string {
  const now = derive(profile.loadout);
  const next = derive({ ...profile.loadout, levels: { ...profile.loadout.levels, [stat]: profile.loadout.levels[stat] + 1 } });
  if (stat === "hp") return `${now.maxHp} → ${next.maxHp}`;
  if (stat === "power") return `${now.power} → ${next.power}`;
  if (stat === "focus") return `${now.focusMax} → ${next.focusMax}`;
  return `${Math.round(now.crit * 100)}% → ${Math.round(next.crit * 100)}%`;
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
  // The room waits for the first input; the pointer shows where a turn would go.
  const waitingRef = useRef(false);
  const aimRef = useRef<{ x: number; y: number } | null>(null);
  const openedRef = useRef<Slot | null>(null);
  const lastRunRef = useRef({ cleared: 0, best: false });
  // The record when this run began; unknown (so never claimed) for a run resumed from disk.
  const bestBeforeRef = useRef(Infinity);
  const [legend, setLegend] = useState<LegendKind[]>([]);
  const [fullSlot, setFullSlot] = useState<Slot | null>(null);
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
        aim: aimRef.current,
        waiting: waitingRef.current ? t("relax.strike.launchHint") : null,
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
      waitingRef.current = true;
      aimRef.current = null;
      const w = worldRef.current;
      setLegend(legendOf(w));
      setHud({ hp: w.ball.hp, focus: w.ball.focus, gold: 0, cds: "" });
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
      bestBeforeRef.current = profile.bestRoom;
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
      openedRef.current = reachCheckpoint(profile, run.room);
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
    lastRunRef.current = { cleared: run.room - run.start, best: run.room - 1 > bestBeforeRef.current };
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
      if (!waitingRef.current) advance(w, elapsed);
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

  /** A turn; the first one in a room launches the ball and costs nothing. */
  const turn = useCallback((go: (w: World) => void) => {
    const w = worldRef.current;
    if (!w) return;
    if (!waitingRef.current) {
      go(w);
      return;
    }
    waitingRef.current = false;
    const focus = w.ball.focus;
    go(w);
    w.ball.focus = focus;
  }, []);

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
      aimRef.current = null;
      turn((w) => deflectDir(w, dir[0], dir[1]));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paused, screen, turn]);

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


  const slots = slotsFor(profile.bestRoom);
  const nextSlot = nextSlotRoom(profile.bestRoom);
  const groupOf = (slot: Slot) => (slot === "skills" ? "skill" : slot === "items" ? "item" : "relic");
  const nameOf = (slot: Slot, id: string) => t(`relax.strike.${groupOf(slot)}.${id}.name`);
  const descOf = (slot: Slot, id: string) => t(`relax.strike.${groupOf(slot)}.${id}.desc`);
  const pips = (used: number, total: number) => (
    <span className="sk-pips" aria-hidden>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="sk-pip" data-on={i < used || undefined} />
      ))}
    </span>
  );

  // ---- loadout (start screen)
  if (screen === "menu") {
    const section = (slot: Slot, title: string) => {
      const owned = profile.owned[slot] as string[];
      const worn = profile.loadout[slot] as string[];
      const full = worn.length >= slots[slot];
      return (
        <section className="sk-section">
          <p className="sk-label">
            {title} {pips(worn.length, slots[slot])} {worn.length}/{slots[slot]}
          </p>
          {owned.length === 0 ? <p className="sk-note">{t("relax.strike.none")}</p> : null}
          <div className="sk-grid">
            {owned.map((id) => {
              const on = worn.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  className="btn sk-pick"
                  aria-pressed={on}
                  data-dim={(full && !on) || undefined}
                  onClick={() => {
                    const ok = toggleEquip(profile, slot, id as SkillId | ItemId | RelicId);
                    setFullSlot(ok ? null : slot);
                    if (!ok) return;
                    persist();
                    refresh();
                  }}
                >
                  <span className="sk-pick-name">{nameOf(slot, id)}</span>
                  {slot === "skills" ? <span className="sk-tag">{t(`relax.strike.trigger.${SKILLS[id as SkillId].trigger}`)}</span> : null}
                  <span className="sk-pick-desc">{descOf(slot, id)}</span>
                </button>
              );
            })}
          </div>
          {fullSlot === slot ? (
            <p className="sk-note sk-warn" role="status">
              {t("relax.strike.slotsFull", { n: slots[slot] })}
            </p>
          ) : null}
        </section>
      );
    };
    return (
      <div className="sk">
        <div className="sk-card sk-menu">
          <h3>{t("relax.strike.loadoutTitle")}</h3>
          <dl className="sk-tiles">
            {(
              [
                ["hp", stat.maxHp],
                ["power", stat.power],
                ["focus", stat.focusMax],
                ["luck", `${Math.round(stat.crit * 100)}%`],
              ] as const
            ).map(([id, value]) => (
              <div key={id} className="sk-tile" title={t(`relax.strike.statDesc.${id}`)}>
                <dt>{t(`relax.strike.stat.${id}`)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {section("skills", t("relax.strike.skills"))}
          {section("items", t("relax.strike.items"))}
          {section("relics", t("relax.strike.relics"))}
          <p className="sk-note">
            {t("relax.strike.slotsHint")} {nextSlot ? t("relax.strike.nextSlot", { n: nextSlot }) : t("relax.strike.allSlots")}
          </p>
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
                  openedRef.current = null;
                  offersRef.current = rollOffers({ rng: (run.seed ^ Math.imul(run.room - 1, 0x85ebca6b)) >>> 0 }, profile, run.room - 1);
                  setScreen("shop");
                }}
              >
                {t("relax.strike.continueRun", { n: run.room, gold: run.gold })}
              </button>
            ) : null}
            {startRooms(profile).map((room, i, all) => (
              <button key={room} type="button" className={`btn${!run && i === all.length - 1 ? " btn-primary" : ""}`} onClick={() => startRun(room)}>
                {t("relax.strike.startAt", { n: room })}
              </button>
            ))}
          </div>
          <p className="sk-note">{t("relax.strike.record", { best: profile.bestRoom, runs: profile.runs })}</p>
        </div>
      </div>
    );
  }

  const cds = hud.cds.split("|");
  // Between rooms the meters show what the run carries.
  const inRoom = screen === "room";
  const hpNow = inRoom ? hud.hp : (run?.hp ?? 0);
  const focusNow = inRoom ? hud.focus : stat.focusMax;
  const offerSlot = (o: Offer): Slot | null => (o.kind === "skill" ? "skills" : o.kind === "item" ? "items" : o.kind === "relic" ? "relics" : null);
  const offerName = (o: Offer): string =>
    o.kind === "mend" ? t("relax.strike.mend") : o.kind === "stat" ? t("relax.strike.upgrade", { stat: t(`relax.strike.stat.${o.stat}`) }) : nameOf(offerSlot(o)!, o.id);
  const offerDesc = (o: Offer): string =>
    o.kind === "mend" ? "" : o.kind === "stat" ? `${t(`relax.strike.statDesc.${o.stat}`)} (${statStep(profile, o.stat)})` : descOf(offerSlot(o)!, o.id);
  const ownedAlready = (o: Offer): boolean => {
    const slot = offerSlot(o);
    return slot != null && o.kind !== "mend" && o.kind !== "stat" && (profile.owned[slot] as string[]).includes(o.id);
  };
  const wornAlready = (o: Offer): boolean => {
    const slot = offerSlot(o);
    return slot != null && o.kind !== "mend" && o.kind !== "stat" && (profile.loadout[slot] as string[]).includes(o.id);
  };
  const toWorld = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * WORLD_W, y: ((e.clientY - rect.top) / rect.height) * WORLD_H };
  };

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
            if (paused || screen !== "room") return;
            const at = toWorld(e);
            turn((w) => deflect(w, at.x, at.y));
          }}
          onPointerMove={(e) => {
            aimRef.current = e.pointerType === "mouse" ? toWorld(e) : null;
          }}
          onPointerLeave={() => {
            aimRef.current = null;
          }}
        />
        {screen === "shop" && run ? (
          <div className="sk-overlay">
            <div className="sk-card" role="dialog" aria-label={t("relax.strike.shopTitle", { room: run.room - 1 })}>
              <h3>{t("relax.strike.shopTitle", { room: run.room - 1 })}</h3>
              <p className="sk-purse">
                <span className="sk-gold">◆ {t("relax.strike.goldLine", { n: run.gold })}</span>
                <span>
                  {t("relax.strike.hp")} {run.hp}/{stat.maxHp}
                </span>
              </p>
              {openedRef.current ? (
                <p className="sk-note sk-good" role="status">
                  {t(`relax.strike.slotOpened.${openedRef.current}`)}
                </p>
              ) : null}
              <div className="sk-list">
                {offersRef.current.map((offer, i) => {
                  const done = ownedAlready(offer);
                  const healthy = offer.kind === "mend" && run.hp >= stat.maxHp;
                  const short = offer.price - run.gold;
                  return (
                    <button
                      key={i}
                      type="button"
                      className="btn sk-pick"
                      data-done={done || undefined}
                      disabled={done || short > 0 || healthy}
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
                      <span className="sk-pick-name">{offerName(offer)}</span>
                      {offer.kind === "mend" ? null : <span className="sk-tag">{t(`relax.strike.kind.${offer.kind}`)}</span>}
                      {offerDesc(offer) ? <span className="sk-pick-desc">{offerDesc(offer)}</span> : null}
                      <span className="sk-price" data-short={(!done && short > 0) || undefined}>
                        {done
                          ? wornAlready(offer)
                            ? t("relax.strike.bought")
                            : t("relax.strike.notWorn")
                          : short > 0
                            ? `${t("relax.strike.goldLine", { n: offer.price })} · ${t("relax.strike.short", { n: short })}`
                            : t("relax.strike.goldLine", { n: offer.price })}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="sk-note">{t("relax.strike.shopNote")}</p>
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
              <p>{t("relax.strike.deadSummary", { n: lastRunRef.current.cleared })}</p>
              {lastRunRef.current.best ? <p className="sk-note sk-good">{t("relax.strike.newBest")}</p> : null}
              <p className="sk-note">{t("relax.strike.deadText")}</p>
              <p className="sk-note">
                {t("relax.strike.record", { best: profile.bestRoom, runs: profile.runs })}
                {nextSlot ? ` · ${t("relax.strike.nextSlot", { n: nextSlot })}` : ""}
              </p>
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
        <p className="sk-note">{t("relax.strike.deflectHint")}</p>
        <p className="sk-label">
          {t("relax.strike.skills")} {pips(profile.loadout.skills.length, slots.skills)}
        </p>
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
        {inRoom && legend.length > 0 ? (
          <>
            <p className="sk-label">{t("relax.strike.legendTitle")}</p>
            <ul className="sk-list sk-legend">
              {legend.map((kind) => (
                <li key={kind}>
                  <BrickIcon kind={kind} />
                  <span>{t(`relax.strike.brick.${kind}`)}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <p className="sk-note">{STATS.map((s) => `${t(`relax.strike.stat.${s}`)} +${profile.loadout.levels[s]}`).join(" · ")}</p>
      </div>
    </div>
  );
}
