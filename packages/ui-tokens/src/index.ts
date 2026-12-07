/** The design handoff's `tokens.json`, as typed values. */

export const colors = {
  brandPlum: "#47203F",
  brandMint: "#A5F3D3",
  brandButter: "#FFE58A",
  surfaceCream: "#FFF9F0",
  textInk: "#221827",
  alertCoral: "#C44C55",
  onPlum: "#FFF9F0",
  onMintAndButter: "#221827",
  /** Not a named token: sampled from the album picker artwork. */
  surfaceLavender: "#E6D8F2",
  /** Not a named token: sampled from the PIN keypad mockup. */
  surfaceSand: "#F7ECDD",
} as const;

export const spacing = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;

export const radii = { control: 12, card: 20, illustratedTile: 24 } as const;

export const touchTarget = { minimum: 48, child: 56 } as const;

/** Sizes in sp on Android and CSS px on web, scaled with the system setting. */
export const fontSize = {
  screenHeading: 24,
  childLabel: 18,
  body: 16,
  supporting: 14,
} as const;

/**
 * One static font file per family and weight: React Native selects a custom
 * weight by family name, not by `fontWeight`.
 */
export const fonts = {
  latin: {
    body: "Nunito-SemiBold",
    label: "Nunito-Bold",
    heading: "Nunito-ExtraBold",
  },
  arabicAdult: {
    body: "Rubik-Medium",
    label: "Rubik-SemiBold",
    heading: "Rubik-Bold",
  },
  arabicChild: {
    body: "BalooBhaijaan2-Bold",
    label: "BalooBhaijaan2-Bold",
    heading: "BalooBhaijaan2-Bold",
  },
  wordmark: "Nunito-ExtraBold",
} as const;

export type FontWeightRole = "body" | "label" | "heading";
export type Audience = "child" | "adult";
export type Script = "latin" | "arabic";

export const fontFamily = (script: Script, audience: Audience, weight: FontWeightRole) => {
  if (script === "latin") return fonts.latin[weight];
  return audience === "child" ? fonts.arabicChild[weight] : fonts.arabicAdult[weight];
};

/** Tablets get the two-column album grid. */
export const breakpoints = { tablet: 700 } as const;
