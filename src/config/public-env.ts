/** App-wide display settings. Overridable at build time with NEXT_PUBLIC_APP_NAME. */
export const publicEnv = {
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME || "Shri Padhmam Manufacturing",
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
};
