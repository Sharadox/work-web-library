/** What a new job needs: its client (a party-web-library party) and a title; the rest is optional. */
export interface JobCreateInput {
  clientPartyId: string;
  title: string;
  /** Where the work happens (an address-web-library address). */
  addressId?: string;
  /** A first note. */
  note?: string;
  priority?: number;
  /** `yyyy-mm-dd`: not before. */
  startOn?: string;
  /** `yyyy-mm-dd`: due. */
  deadlineOn?: string;
}
