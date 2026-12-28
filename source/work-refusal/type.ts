/** What a refusal says beside its reason: the things it is about (a blocking task, a state). */
export type WorkRefusalDetail = Readonly<Record<string, string | number | boolean | null | readonly string[]>>;
