/** A version of the quotation terms in one language. */
export interface TermsVersionInput {
  /** The version, kebab-case (`2027-01`), the same in every language. */
  identifier: string;
  /** Its language (`pt`, `en`, `pt-pt`). */
  localeIdentifier: string;
  /** The PDF's SHA-256, 64 lowercase hexadecimal characters. */
  sha256: string;
  /** The PDF, a file-web-library file. */
  fileId: string;
}

/** A recorded terms version. */
export interface TermsVersion extends TermsVersionInput {
  id: string;
  createdAt: Date;
}
