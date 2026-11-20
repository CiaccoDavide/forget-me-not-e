/**
 * Phone format bar above the soft keyboard (#140).
 */
import {
  Bold,
  Calendar,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  Code2,
  Hash,
  Heading,
  Italic,
  Keyboard,
  Link2,
  List,
  Mic,
  Redo2,
  Undo2,
} from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { initialPtt, pttCancel, pttPress, pttRelease, type PttResult } from "./pushToTalk";

export type MobileFormatBarProps = {
  disabled?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCheckbox: () => void;
  onBullet: () => void;
  onHeading: () => void;
  onBold: () => void;
  onItalic: () => void;
  onLink: () => void;
  onWiki: () => void;
  onTag: () => void;
  onCode: () => void;
  onDue: () => void;
  onEvent: () => void;
  onSlash: () => void;
  onHideKeyboard: () => void;
  /** On-device dictation (#147): hold to talk, or tap to start / stop. */
  dictation?: {
    recording: boolean;
    busy: boolean;
    onStart: () => void;
    onStop: () => void;
  };
};

type Item = {
  id: string;
  labelKey: string;
  icon: typeof Bold;
  run: () => void;
  text?: string;
};

export function MobileFormatBar({
  disabled = false,
  onUndo,
  onRedo,
  onCheckbox,
  onBullet,
  onHeading,
  onBold,
  onItalic,
  onLink,
  onWiki,
  onTag,
  onCode,
  onDue,
  onEvent,
  onSlash,
  onHideKeyboard,
  dictation,
}: MobileFormatBarProps) {
  const { t } = useTranslation();
  const ptt = useRef(initialPtt);
  const apply = (r: PttResult) => {
    ptt.current = r.state;
    if (r.action === "start") dictation?.onStart();
    if (r.action === "stop") dictation?.onStop();
  };

  const items: Item[] = [
    { id: "undo", labelKey: "editor.undo", icon: Undo2, run: onUndo },
    { id: "redo", labelKey: "editor.redo", icon: Redo2, run: onRedo },
    {
      id: "checkbox",
      labelKey: "editor.checkbox",
      icon: CheckSquare,
      run: onCheckbox,
    },
    { id: "bullet", labelKey: "editor.bulletList", icon: List, run: onBullet },
    { id: "heading", labelKey: "editor.headingCycle", icon: Heading, run: onHeading },
    { id: "bold", labelKey: "editor.bold", icon: Bold, run: onBold },
    { id: "italic", labelKey: "editor.italic", icon: Italic, run: onItalic },
    { id: "link", labelKey: "editor.link", icon: Link2, run: onLink },
    {
      id: "wiki",
      labelKey: "editor.wikiLink",
      icon: Link2,
      run: onWiki,
      text: "[[",
    },
    { id: "tag", labelKey: "editor.insertTag", icon: Hash, run: onTag },
    { id: "code", labelKey: "editor.inlineCode", icon: Code2, run: onCode },
    {
      id: "due",
      labelKey: "editor.setDueDate",
      icon: Calendar,
      run: onDue,
    },
    {
      id: "event",
      labelKey: "editor.setEvent",
      icon: CalendarClock,
      run: onEvent,
    },
    {
      id: "slash",
      labelKey: "editor.slashMenu",
      icon: ChevronDown,
      run: onSlash,
      text: "/",
    },
    {
      id: "hide",
      labelKey: "editor.hideKeyboard",
      icon: Keyboard,
      run: onHideKeyboard,
    },
  ];

  return (
    <div
      className="mobile-format-bar"
      role="toolbar"
      aria-label={t("editor.mobileFormatBar")}
    >
      <div className="mobile-format-bar-scroll">
        {dictation && (
          <button
            type="button"
            className={`mobile-format-bar-btn mobile-format-bar-mic${
              dictation.recording ? " mobile-format-bar-btn--recording" : ""
            }`}
            title={t(dictation.recording ? "dictation.stopDictate" : "dictation.dictate")}
            aria-label={t(dictation.recording ? "dictation.stopDictate" : "dictation.dictate")}
            aria-pressed={dictation.recording}
            disabled={disabled || (dictation.busy && !dictation.recording)}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              apply(
                pttPress(ptt.current, e.timeStamp, {
                  busy: dictation.busy,
                  recording: dictation.recording,
                }),
              );
            }}
            onPointerUp={(e) => apply(pttRelease(ptt.current, e.timeStamp))}
            onPointerCancel={() => apply(pttCancel(ptt.current))}
            onKeyDown={(e) => {
              // Keyboard / switch access: Enter or Space toggles.
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault();
              if (dictation.recording) dictation.onStop();
              else if (!dictation.busy) dictation.onStart();
            }}
          >
            <Mic size={18} strokeWidth={1.75} aria-hidden />
          </button>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className="mobile-format-bar-btn"
              title={t(item.labelKey)}
              aria-label={t(item.labelKey)}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={item.run}
            >
              {item.text ? (
                <span className="mobile-format-bar-text" aria-hidden>
                  {item.text}
                </span>
              ) : (
                <Icon size={18} strokeWidth={1.75} aria-hidden />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
