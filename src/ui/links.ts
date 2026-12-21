/** Official pages linked from the app. */
export const LINKS = {
  /** Where users create a Gemini API key. */
  aiStudioKeys: 'https://aistudio.google.com/apikey',
  /** Gemini API Additional Terms of Service (covers free-tier data use). */
  geminiTerms: 'https://aistudio.google.com/docs/terms',
  googlePrivacy: 'https://policies.google.com/privacy',
} as const;

/** Shown on the key screen and in Settings. Based on the Gemini API terms for unpaid services. */
export const PRIVACY_NOTE =
  'When AI is on, camera frames and the photos you edit are sent to Google to be analyzed. On the free tier, ' +
  'Google may use this data to improve its products, and human reviewers may see it. Do not scan anything ' +
  'private or sensitive. Shotline itself has no server, no account and no tracking.';
