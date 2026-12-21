import type { FeedFilter } from "@sharadox/work-web-library/feed-order/type";

/** Whose feed. */
export interface FeedReadInput {
  /** The person's Account. */
  accountId: string;
  /** The person's platform Roles. */
  roleIds: readonly string[];
  filter?: FeedFilter;
}
