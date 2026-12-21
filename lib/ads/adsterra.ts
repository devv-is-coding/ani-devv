export const ADSTERRA_FRAME_HOSTS = ["bauval.org"] as const;

export const ADSTERRA_UNITS = {
  mobile: {
    key: "f63f41ca81f3118189862f0439621f81",
    width: 320,
    height: 50,
  },
  desktop: {
    key: "a6537fd076eb7cae510362ebde486671",
    width: 728,
    height: 90,
  },
} as const;

export type AdsterraUnit = (typeof ADSTERRA_UNITS)[keyof typeof ADSTERRA_UNITS];

export function adsterraScriptUrl(unit: AdsterraUnit): string {
  return `https://${ADSTERRA_FRAME_HOSTS[0]}/22/${unit.key}`;
}
