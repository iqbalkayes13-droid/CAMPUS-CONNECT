export interface ThemePalette {
  bg: string;
  surface: string;
  text: string;
  muted: string;
  primary: string;
  onPrimary: string;
  cta: string;
  onCta: string;
  link: string;
  gold: string;
  goldText: string;
  border: string;
  danger: string;
  onDanger: string;
  success: string;
  onSuccess: string;
  warning: string;
  ownMessageBg: string;
  badgeCompetitionBg: string;
  badgeSeminarBg: string;
  badgeWorkshopBg: string;
  badgeHackathonBg: string;
  badgeText: string;
}

export const LIGHT_TOKENS: ThemePalette = {
  bg: "#F5F1E0",
  surface: "#FBF8EC",
  text: "#2B3426",
  muted: "#613A2E",
  primary: "#333D2D",
  onPrimary: "#F5F1E0",
  cta: "#A3320B",
  onCta: "#FBF8EC",
  link: "#8F2C09",
  gold: "#A98544",
  goldText: "#7A5A1E",
  border: "#8C7B5E",
  danger: "#B42318",
  onDanger: "#FBF8EC",
  success: "#166534",
  onSuccess: "#FBF8EC",
  warning: "#8A5A00",
  ownMessageBg: "#EBE6D2",
  badgeCompetitionBg: "#EDE3C4",
  badgeSeminarBg: "#DCE6D5",
  badgeWorkshopBg: "#F1DFD6",
  badgeHackathonBg: "#E6E4D0",
  badgeText: "#2B3426",
};

export const DARK_TOKENS: ThemePalette = {
  bg: "#1E2619",
  surface: "#2A3425",
  text: "#F5F1E0",
  muted: "#D2CBB2",
  primary: "#F5F1E0",
  onPrimary: "#1E2619",
  cta: "#C2491F",
  onCta: "#FFFFFF",
  link: "#E8A07A",
  gold: "#C9A45C",
  goldText: "#C9A45C",
  border: "#7C8A72",
  danger: "#FCA5A5",
  onDanger: "#1E2619",
  success: "#86EFAC",
  onSuccess: "#1E2619",
  warning: "#FCD34D",
  ownMessageBg: "#34412E",
  badgeCompetitionBg: "#EDE3C4",
  badgeSeminarBg: "#DCE6D5",
  badgeWorkshopBg: "#F1DFD6",
  badgeHackathonBg: "#E6E4D0",
  badgeText: "#1E2619",
};
