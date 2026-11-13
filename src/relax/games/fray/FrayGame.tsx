/**
 * Inkfray (#181): a real-time arena roguelike. The rules live in
 * `engine.ts` and what persists in `meta.ts`; this component runs the loop,
 * reads keyboard, mouse and touch, draws, and shows the camp (loadout and
 * skill tree), the reward pick and the HUD.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { GameProps } from "../../registry";
import { WORLD_H, WORLD_W } from "./arena";
import { BLADE_IDS, BOON_IDS, PATHS, QUILL_IDS, SPELL_IDS, TREE, derive, isBossRoom, skillPrice } from "./content";
import { createStepper, createWorld, drainEvents, idleInput, type Input, type World } from "./engine";
import {
  SLOTS,
  buildOf,
  clearRoom,
  endRun,
  equip,
  learn,
  learnState,
  newRun,
  normalizeProfile,
  normalizeRun,
  rollRewards,
  takeReward,
  type Profile,
  type Reward,
  type Run,
  type Slot,
} from "./meta";
import { draw, feedEffects, noEffects, readPalette, stepEffects, type Effects, type Palette } from "./render";
import "./fray.css";

type Saved = { profile: Profile; run: Run | null };
type Screen = "camp" | "room" | "reward" | "dead";
type Hud = { hp: number; mana: number; dash: number; ink: number };

function readSaved(raw: unknown): Saved {
  const s = (raw && typeof raw === "object" ? raw : {}) as { profile?: unknown; run?: unknown };
  const profile = normalizeProfile(s.profile);
  return { profile, run: normalizeRun(s.run, profile) };
}

const SLOT_IDS: Record<Slot, readonly string[]> = { blade: BLADE_IDS, quill: QUILL_IDS, spell: SPELL_IDS };
const MOVE_KEYS: Record<string, [number, number]> = {
  w: [0, -1],
  arrowup: [0, -1],
  s: [0, 1],
  arrowdown: [0, 1],
  a: [-1, 0],
  arrowleft: [-1, 0],
  d: [1, 0],
  arrowright: [1, 0],
};
const ACTION_KEYS = ["j", "k", "l", "q", " "];

export default function FrayGame({ paused, stats, saveProgress, reportResult, setStatus, celebrate }: GameProps) {
  const { t } = useTranslation();
  const initial = useMemo(() => readSaved(stats.progress), [stats.progress]);
  const profileRef = useRef<Profile>(initial.profile);
  const runRef = useRef<Run | null>(initial.run);
  const worldRef = useRef<World | null>(null);
  const rewardsRef = useRef<Reward[]>([]);
  const [screen, setScreen] = useState<Screen>("camp");
  const [tab, setTab] = useState<"loadout" | "tree">("loadout");
  const [, setVersion] = useState(0);
  const [hud, setHud] = useState<Hud>({ hp: 0, mana: 0, dash: 1, ink: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paletteRef = useRef<Palette | null>(null);
  const fxRef = useRef<Effects>(noEffects());
  // What the player is holding right now; `once` holds taps until a step has seen them.
  const keysRef = useRef(new Set<string>());
  const mouseRef = useRef({ aim: null as { x: number; y: number } | null, blade: false, quill: false });
  const touchRef = useRef({ id: -1, ox: 0, oy: 0, mx: 0, my: 0, used: false });
  const onceRef = useRef({ spell: false, dash: false });
  const reducedMotion = useRef(typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true);
  const refresh = () => setVersion((n) => n + 1);

  const persist = useCallback(() => {
    saveProgress({ profile: profileRef.current, run: runRef.current } satisfies Saved);
  }, [saveProgress]);

  const releaseAll = useCallback(() => {
    keysRef.current.clear();
    mouseRef.current.blade = false;
    mouseRef.current.quill = false;
    touchRef.current.id = -1;
    touchRef.current.mx = 0;
    touchRef.current.my = 0;
    onceRef.current.spell = false;
    onceRef.current.dash = false;
  }, []);

  const readInput = useCallback((): Input => {
    const input = idleInput();
    const keys = keysRef.current;
    for (const [key, [x, y]] of Object.entries(MOVE_KEYS)) {
      if (!keys.has(key)) continue;
      input.mx += x;
      input.my += y;
    }
    const touch = touchRef.current;
    if (touch.id >= 0) {
      input.mx = touch.mx;
      input.my = touch.my;
    }
    const mouse = mouseRef.current;
    input.aim = mouse.aim;
    input.blade = mouse.blade || keys.has("j");
    input.quill = mouse.quill || keys.has("k");
    input.spell = keys.has("l") || keys.has("q") || onceRef.current.spell;
    input.dash = onceRef.current.dash;
    input.auto = profileRef.current.auto || touch.used;
    return input;
  }, []);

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
      const boss = w.enemies.find((e) => e.boss != null);
      draw(ctx, w, paletteRef.current, canvas.width / WORLD_W, {
        bossName: boss?.boss ? t(`relax.fray.boss.${boss.boss}`) : "",
        fx: fxRef.current,
        now,
        still: reducedMotion.current,
      });
    },
    [t],
  );

  const enterRoom = useCallback(
    (run: Run) => {
      runRef.current = run;
      worldRef.current = createWorld(run.seed, run.room, buildOf(profileRef.current, run), { hp: run.hp, revived: run.revived });
      fxRef.current = noEffects();
      releaseAll();
      setScreen("room");
      requestAnimationFrame(() => {
        paint(performance.now());
        canvasRef.current?.focus();
      });
    },
    [paint, releaseAll],
  );

  const showRewards = useCallback((run: Run) => {
    rewardsRef.current = rollRewards(profileRef.current, run);
    setScreen("reward");
  }, []);

  const roomCleared = useCallback(
    (w: World) => {
      const run = runRef.current!;
      if (isBossRoom(run.room)) celebrate();
      clearRoom(profileRef.current, run, w);
      persist();
      showRewards(run);
    },
    [celebrate, persist, showRewards],
  );

  const heroFell = useCallback(
    (w: World) => {
      const run = runRef.current!;
      const profile = profileRef.current;
      endRun(profile, run, w);
      // Rooms cleared is the score. Reporting clears the saved blob, so save again.
      reportResult({ won: run.room > 1, score: run.room - 1 });
      saveProgress({ profile, run: null } satisfies Saved);
      setScreen("dead");
    },
    [reportResult, saveProgress],
  );

  // The loop: stops entirely while paused or away from a room.
  useEffect(() => {
    if (paused || screen !== "room") {
      releaseAll();
      return;
    }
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
      if (advance(w, readInput(), elapsed) > 0) {
        onceRef.current.spell = false;
        onceRef.current.dash = false;
      }
      const fx = fxRef.current;
      feedEffects(fx, drainEvents(w), now);
      stepEffects(fx, Math.min(0.05, elapsed));
      paint(now);
      if (now - hudAt > 90) {
        hudAt = now;
        const dash = 1 - Math.max(0, w.hero.dashCd) / w.stats.dashCd;
        setHud((h) =>
          h.hp === w.hero.hp && Math.abs(h.mana - w.hero.mana) < 1 && Math.abs(h.dash - dash) < 0.04 && h.ink === w.ink
            ? h
            : { hp: w.hero.hp, mana: w.hero.mana, dash, ink: w.ink },
        );
      }
      if (w.phase === "cleared") {
        roomCleared(w);
        return;
      }
      if (w.phase === "dead") {
        heroFell(w);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [heroFell, paint, paused, readInput, releaseAll, roomCleared, screen]);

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
    if (paused || screen !== "room") return;
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA");
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      const key = e.key.toLowerCase();
      if (!(key in MOVE_KEYS) && !ACTION_KEYS.includes(key)) return;
      // Space on a focused button would also press it.
      e.preventDefault();
      if (key === " ") {
        if (!e.repeat) onceRef.current.dash = true;
        return;
      }
      keysRef.current.add(key);
      // Attacking from the keyboard hands the aim back to the hero.
      if (ACTION_KEYS.includes(key)) mouseRef.current.aim = null;
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [paused, screen]);

  const profile = profileRef.current;
  const run = runRef.current;
  const maxHp = run ? derive(buildOf(profile, run)).maxHp : derive({ loadout: profile.loadout, ranks: profile.ranks, boons: {} }).maxHp;

  useEffect(() => {
    setStatus(screen === "room" && run ? t("relax.fray.statusLine", { room: run.room, hp: hud.hp, max: maxHp, ink: profile.ink + hud.ink }) : "");
  });

  // ---- camp: loadout and skill tree
  if (screen === "camp") {
    return (
      <div className="fr">
        <div className="fr-card fr-camp">
          <div className="fr-row fr-head">
            <button type="button" className="btn" aria-pressed={tab === "loadout"} onClick={() => setTab("loadout")}>
              {t("relax.fray.tabLoadout")}
            </button>
            <button type="button" className="btn" aria-pressed={tab === "tree"} onClick={() => setTab("tree")}>
              {t("relax.fray.tabTree")}
            </button>
            <span className="fr-ink">◆ {t("relax.fray.inkLine", { n: profile.ink })}</span>
          </div>

          {tab === "loadout" ? (
            <>
              <h3>{t("relax.fray.loadoutTitle")}</h3>
              {SLOTS.map((slot) => (
                <div key={slot}>
                  <p className="fr-label">{t(`relax.fray.slot.${slot}`)}</p>
                  <div className="fr-grid">
                    {SLOT_IDS[slot].map((id) => {
                      const owned = (profile.armory[slot] as string[]).includes(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          className="btn fr-pick"
                          disabled={!owned}
                          aria-pressed={profile.loadout[slot] === id}
                          onClick={() => {
                            equip(profile, slot, id as never);
                            persist();
                            refresh();
                          }}
                        >
                          <span className="fr-pick-name">{owned ? t(`relax.fray.${slot}.${id}.name`) : "?"}</span>
                          <span className="fr-pick-desc">{owned ? t(`relax.fray.${slot}.${id}.desc`) : t("relax.fray.locked")}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <label className="fr-check">
                <input
                  type="checkbox"
                  checked={profile.auto}
                  onChange={(e) => {
                    profile.auto = e.target.checked;
                    persist();
                    refresh();
                  }}
                />
                <span>
                  {t("relax.fray.autoAttack")}
                  <span className="fr-pick-desc"> — {t("relax.fray.autoAttackHint")}</span>
                </span>
              </label>
            </>
          ) : (
            <>
              <p className="muted">{t("relax.fray.treeHint")}</p>
              <div className="fr-tree">
                {PATHS.map((path) => (
                  <section key={path} className="fr-path" aria-label={t(`relax.fray.path.${path}.name`)}>
                    <h3>{t(`relax.fray.path.${path}.name`)}</h3>
                    <p className="fr-pick-desc">{t(`relax.fray.path.${path}.desc`)}</p>
                    {TREE[path].map(([id, max]) => {
                      const state = learnState(profile, id);
                      const rank = profile.ranks[id];
                      return (
                        <button
                          key={id}
                          type="button"
                          className="btn fr-pick"
                          data-state={state}
                          disabled={state !== "ok"}
                          onClick={() => {
                            if (!learn(profile, id)) return;
                            persist();
                            refresh();
                          }}
                        >
                          <span className="fr-pick-name">
                            {t(`relax.fray.skill.${id}.name`)} · {t("relax.fray.rank", { n: rank, max })}
                          </span>
                          <span className="fr-pick-desc">{t(`relax.fray.skill.${id}.desc`)}</span>
                          <span className="fr-pick-cost">
                            {state === "mastered"
                              ? t("relax.fray.mastered")
                              : state === "locked"
                                ? t("relax.fray.needsPrev")
                                : t("relax.fray.learn", { n: skillPrice(id, rank) })}
                          </span>
                        </button>
                      );
                    })}
                  </section>
                ))}
              </div>
            </>
          )}

          <div className="fr-row">
            {run ? (
              <button type="button" className="btn btn-primary" onClick={() => (run.owed ? showRewards(run) : enterRoom(run))}>
                {t("relax.fray.continueRun", { n: run.room })}
              </button>
            ) : null}
            <button
              type="button"
              className={`btn${run ? "" : " btn-primary"}`}
              onClick={() => {
                const next = newRun(profile, (Math.random() * 0xffffffff) >>> 0);
                runRef.current = next;
                persist();
                enterRoom(next);
              }}
            >
              {t("relax.fray.start")}
            </button>
          </div>
          <p className="muted">{t("relax.fray.record", { best: profile.bestRoom, runs: profile.runs })}</p>
        </div>
      </div>
    );
  }

  const stat = run ? derive(buildOf(profile, run)) : null;
  const inRoom = screen === "room";
  const hpNow = inRoom ? hud.hp : (run?.hp ?? 0);
  const boons = run ? BOON_IDS.filter((id) => (run.boons[id] ?? 0) > 0) : [];
  const toWorld = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * WORLD_W, y: ((e.clientY - rect.top) / rect.height) * WORLD_H };
  };
  const rewardText = (r: Reward, part: "name" | "desc") => t(`relax.fray.${r.kind}.${r.id}.${part}`);

  return (
    <div className="fr">
      <div className="fr-board">
        <canvas
          ref={canvasRef}
          className="fr-canvas"
          tabIndex={0}
          role="img"
          aria-label={t("relax.fray.canvasLabel", { room: run?.room ?? 1 })}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (paused || !inRoom) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            if (e.pointerType === "touch") {
              // A thumb anywhere on the field is a stick: drag to move.
              const touch = touchRef.current;
              touch.id = e.pointerId;
              touch.ox = e.clientX;
              touch.oy = e.clientY;
              touch.mx = 0;
              touch.my = 0;
              touch.used = true;
              mouseRef.current.aim = null;
              return;
            }
            mouseRef.current.aim = toWorld(e);
            if (e.button === 2) mouseRef.current.quill = true;
            else mouseRef.current.blade = true;
          }}
          onPointerMove={(e) => {
            const touch = touchRef.current;
            if (e.pointerType === "touch") {
              if (e.pointerId !== touch.id) return;
              touch.mx = Math.max(-1, Math.min(1, (e.clientX - touch.ox) / 36));
              touch.my = Math.max(-1, Math.min(1, (e.clientY - touch.oy) / 36));
              return;
            }
            mouseRef.current.aim = toWorld(e);
          }}
          onPointerUp={(e) => {
            if (e.pointerType === "touch") {
              if (e.pointerId === touchRef.current.id) {
                touchRef.current.id = -1;
                touchRef.current.mx = 0;
                touchRef.current.my = 0;
              }
              return;
            }
            if (e.button === 2) mouseRef.current.quill = false;
            else mouseRef.current.blade = false;
          }}
          onPointerCancel={releaseAll}
        />
        {screen === "reward" && run ? (
          <div className="fr-overlay">
            <div className="fr-card" role="dialog" aria-label={t("relax.fray.rewardTitle", { room: run.room - 1 })}>
              <h3>{t("relax.fray.rewardTitle", { room: run.room - 1 })}</h3>
              <p className="muted">
                {t("relax.fray.rewardPick")} · ◆ {t("relax.fray.inkLine", { n: profile.ink })}
              </p>
              <div className="fr-list">
                {rewardsRef.current.map((reward, i) => (
                  <button
                    key={`${reward.kind}:${reward.id}`}
                    type="button"
                    className="btn fr-pick"
                    autoFocus={i === 0}
                    onClick={() => {
                      takeReward(profile, run, reward);
                      persist();
                      enterRoom(run);
                    }}
                  >
                    <span className="fr-pick-name">
                      {reward.kind === "boon" ? "" : `${t(`relax.fray.slot.${reward.kind}`)}: `}
                      {rewardText(reward, "name")}
                    </span>
                    <span className="fr-pick-desc">{rewardText(reward, "desc")}</span>
                    <span className="fr-pick-cost">{reward.kind === "boon" ? t("relax.fray.rewardBoon") : t("relax.fray.rewardNew")}</span>
                  </button>
                ))}
              </div>
              {isBossRoom(run.room) ? <p className="muted">{t("relax.fray.bossAhead")}</p> : null}
              <div className="fr-row">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    worldRef.current = null;
                    setScreen("camp");
                  }}
                >
                  {t("relax.fray.toCamp")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
        {screen === "dead" && run ? (
          <div className="fr-overlay">
            <div className="fr-card" role="dialog" aria-label={t("relax.fray.deadTitle", { room: run.room })}>
              <h3>{t("relax.fray.deadTitle", { room: run.room })}</h3>
              <p>{t("relax.fray.deadText", { ink: run.ink })}</p>
              <p className="muted">{t("relax.fray.record", { best: profile.bestRoom, runs: profile.runs })}</p>
              <div className="fr-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  autoFocus
                  onClick={() => {
                    worldRef.current = null;
                    runRef.current = null;
                    setTab("tree");
                    setScreen("camp");
                  }}
                >
                  {t("relax.fray.toCamp")}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="fr-side">
        <div className="fr-meter">
          <span>
            {t("relax.fray.hp")} {hpNow}/{maxHp}
          </span>
          <progress className="fr-bar" max={maxHp} value={hpNow} data-tone={hpNow <= maxHp / 3 ? "low" : undefined} aria-hidden />
        </div>
        <div className="fr-meter">
          <span>
            {t("relax.fray.mana")} {Math.floor(inRoom ? hud.mana : (stat?.maxMana ?? 0))}
          </span>
          <progress className="fr-bar" max={stat?.maxMana ?? 100} value={inRoom ? hud.mana : (stat?.maxMana ?? 100)} data-tone="mana" aria-hidden />
        </div>
        <div className="fr-meter">
          <span>{t("relax.fray.dash")}</span>
          <progress className="fr-bar" max={1} value={inRoom ? hud.dash : 1} data-tone="dash" aria-hidden />
        </div>
        <div className="fr-row">
          <button type="button" className="btn" disabled={!inRoom} onPointerDown={() => (onceRef.current.spell = true)}>
            {t("relax.fray.castButton")}
          </button>
          <button type="button" className="btn" disabled={!inRoom} onPointerDown={() => (onceRef.current.dash = true)}>
            {t("relax.fray.dashButton")}
          </button>
        </div>
        {run ? (
          <ul className="fr-chips">
            {SLOTS.map((slot) => (
              <li key={slot} className="fr-chip" title={t(`relax.fray.${slot}.${run.loadout[slot]}.desc`)}>
                {t(`relax.fray.${slot}.${run.loadout[slot]}.name`)}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="fr-label">{t("relax.fray.boons")}</p>
        <ul className="fr-chips">
          {boons.length === 0 ? <li className="muted">{t("relax.fray.noBoons")}</li> : null}
          {boons.map((id) => (
            <li key={id} className="fr-chip" title={t(`relax.fray.boon.${id}.desc`)}>
              {t(`relax.fray.boon.${id}.name`)}
              {(run?.boons[id] ?? 0) > 1 ? ` ×${run?.boons[id]}` : ""}
            </li>
          ))}
        </ul>
        <p className="muted">{t("relax.fray.keysHint")}</p>
      </div>
    </div>
  );
}
