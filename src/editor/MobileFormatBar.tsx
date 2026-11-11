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
  Redo2,
  Undo2,
} from "lucide-react";
import { useTranslation } from "react-i18next";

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
}: MobileFormatBarProps) {
  const { t } = useTranslation();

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
