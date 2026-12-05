import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/theme/contrast";
import { DARK_TOKENS, LIGHT_TOKENS, type ThemePalette } from "@/lib/theme/tokens";

interface ContrastCheck {
  label: string;
  fg: keyof ThemePalette;
  bg: keyof ThemePalette;
  minRatio: number;
}

const CHECKS: ContrastCheck[] = [
  { label: "text on bg", fg: "text", bg: "bg", minRatio: 4.5 },
  { label: "text on surface", fg: "text", bg: "surface", minRatio: 4.5 },
  { label: "muted on bg", fg: "muted", bg: "bg", minRatio: 4.5 },
  { label: "muted on surface", fg: "muted", bg: "surface", minRatio: 4.5 },
  { label: "link on bg", fg: "link", bg: "bg", minRatio: 4.5 },
  { label: "link on surface", fg: "link", bg: "surface", minRatio: 4.5 },
  { label: "onPrimary on primary", fg: "onPrimary", bg: "primary", minRatio: 4.5 },
  { label: "onCta on cta", fg: "onCta", bg: "cta", minRatio: 4.5 },
  { label: "goldText on bg", fg: "goldText", bg: "bg", minRatio: 4.5 },
  { label: "goldText on surface", fg: "goldText", bg: "surface", minRatio: 4.5 },
  { label: "danger on bg", fg: "danger", bg: "bg", minRatio: 4.5 },
  { label: "danger on surface", fg: "danger", bg: "surface", minRatio: 4.5 },
  { label: "onDanger on danger", fg: "onDanger", bg: "danger", minRatio: 4.5 },
  { label: "success on bg", fg: "success", bg: "bg", minRatio: 4.5 },
  { label: "success on surface", fg: "success", bg: "surface", minRatio: 4.5 },
  { label: "onSuccess on success", fg: "onSuccess", bg: "success", minRatio: 4.5 },
  { label: "warning on bg", fg: "warning", bg: "bg", minRatio: 4.5 },
  { label: "warning on surface", fg: "warning", bg: "surface", minRatio: 4.5 },
  { label: "text on ownMessageBg", fg: "text", bg: "ownMessageBg", minRatio: 4.5 },
  { label: "muted on ownMessageBg", fg: "muted", bg: "ownMessageBg", minRatio: 4.5 },
  { label: "badgeText on Competition badge", fg: "badgeText", bg: "badgeCompetitionBg", minRatio: 4.5 },
  { label: "badgeText on Seminar badge", fg: "badgeText", bg: "badgeSeminarBg", minRatio: 4.5 },
  { label: "badgeText on Workshop badge", fg: "badgeText", bg: "badgeWorkshopBg", minRatio: 4.5 },
  { label: "badgeText on Hackathon badge", fg: "badgeText", bg: "badgeHackathonBg", minRatio: 4.5 },
  // Large text, decorative borders, and UI components (>= 3.0:1)
  { label: "gold (large/UI) on bg", fg: "gold", bg: "bg", minRatio: 3.0 },
  { label: "gold (large/UI) on surface", fg: "gold", bg: "surface", minRatio: 3.0 },
  { label: "border on bg", fg: "border", bg: "bg", minRatio: 3.0 },
  { label: "border on surface", fg: "border", bg: "surface", minRatio: 3.0 },
];

describe("Earthy Campus WCAG 2.1 AA contrast checks", () => {
  it.each([
    ["LIGHT", LIGHT_TOKENS],
    ["DARK", DARK_TOKENS],
  ] as const)("%s theme passes all text, badge, and UI component contrast checks", (themeName, palette) => {
    for (const check of CHECKS) {
      const fg = palette[check.fg];
      const bg = palette[check.bg];
      const ratio = contrastRatio(fg, bg);
      expect(
        ratio,
        `${themeName} "${check.label}" (${fg} on ${bg}) got ${ratio.toFixed(2)}:1, expected >= ${check.minRatio}:1`
      ).toBeGreaterThanOrEqual(check.minRatio);
    }
  });

  it("globals.css declares the exact Earthy Campus token values for light and dark themes", () => {
    const css = readFileSync(
      path.resolve(process.cwd(), "app", "globals.css"),
      "utf8"
    );
    for (const val of [
      LIGHT_TOKENS.bg,
      LIGHT_TOKENS.surface,
      LIGHT_TOKENS.text,
      LIGHT_TOKENS.muted,
      LIGHT_TOKENS.primary,
      LIGHT_TOKENS.cta,
      LIGHT_TOKENS.link,
      LIGHT_TOKENS.gold,
      LIGHT_TOKENS.goldText,
      LIGHT_TOKENS.border,
      DARK_TOKENS.bg,
      DARK_TOKENS.surface,
      DARK_TOKENS.cta,
      DARK_TOKENS.link,
      DARK_TOKENS.gold,
      DARK_TOKENS.border,
    ]) {
      expect(css.toUpperCase()).toContain(val.toUpperCase());
    }
  });
});
