/** The languages the work screens speak. */
export type WorkLocale = "en" | "pt";

/** One text in every language of the screens. */
export type WorkText = Record<WorkLocale, string>;
