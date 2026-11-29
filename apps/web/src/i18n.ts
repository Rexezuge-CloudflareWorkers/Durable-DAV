import { createSpaI18n } from '@rexezuge/web/i18n';
import en from './locales/en/translation.json';

/**
 * The tags the SPA ships a bundle for.
 *
 * Declared as a literal here because `rexezuge locales validate --tags` reads
 * this file to check it against the `locales/<tag>/` directories. Adding a
 * language means adding the directory, the tag here, and a loader below.
 */
export const SUPPORTED_LANGUAGES = ['en'] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export const LANGUAGE_STORAGE_KEY = 'durable-dav-lng';

/**
 * The SPA's i18n runtime: the initialized instance (registered with
 * `react-i18next`), the tag normalizer, and the loader `useSpaLanguage` drives.
 * English is bundled; later bundles would be lazy `import()` loaders keyed by tag.
 */
export const spaI18n = createSpaI18n({
  supported: SUPPORTED_LANGUAGES,
  fallback: 'en',
  resources: { en },
  storageKey: LANGUAGE_STORAGE_KEY,
});

export const normalizeLanguage = (tag: string | null | undefined): SupportedLanguage => spaI18n.normalize(tag);
