// The colours a user can pick for the banner at the top of their profile.
// The key is saved on the account (bannerKey), so everyone who opens the profile sees the same banner.
// The gradients are bright enough to look right in both the light and the dark theme.

export const BANNERS = {
  b1: { label: 'Blue', colors: ['#1F3A60', '#2E5A94'] },
  b2: { label: 'Indigo', colors: ['#28408A', '#5A62C2'] },
  b3: { label: 'Ocean', colors: ['#1D4F7A', '#3A86BF'] },
  b4: { label: 'Mint', colors: ['#14524A', '#2F8F7C'] },
  b5: { label: 'Sunset', colors: ['#A8431A', '#F08A3C'] },
  b6: { label: 'Berry', colors: ['#7A1F5C', '#D0507F'] },
  b7: { label: 'Gold', colors: ['#8F6410', '#E3B33A'] },
  b8: { label: 'Graphite', colors: ['#2A2F38', '#5A6372'] },
} as const satisfies Record<string, { label: string; colors: readonly [string, string] }>;

export type BannerKey = keyof typeof BANNERS;
export const BANNER_KEYS = Object.keys(BANNERS) as BannerKey[];

// The banner's two colours; the app's blue when none was chosen
export function bannerColors(key: string | null | undefined): [string, string] {
  const banner = BANNERS[(key ?? 'b1') as BannerKey] ?? BANNERS.b1;
  return [banner.colors[0], banner.colors[1]];
}
