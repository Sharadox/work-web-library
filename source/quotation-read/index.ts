import { sql, type Kysely } from "kysely";
import { readMoney } from "@sharadox/work-web-library/money-read";
import { readQuotationState } from "@sharadox/work-web-library/quotation-state";
import type { Quotation, QuotationUnit } from "@sharadox/work-web-library/quotation-read/type";
import type { WorkOptions } from "@sharadox/work-web-library/work/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/** When the quotation in the query had a row in a fact table, or null. */
const factTime = (table: string) =>
  sql<Date | null>`(select ${sql.ref(`${table}.created_at`)} from ${sql.table(table)} where ${sql.ref(`${table}.quotation_id`)} = quotation.id)`;

/**
 * One quotation as frozen: its lines (with their own discounts and the item type's unit), its discounts, the amounts
 * per tax rate and the totals; its state (`readQuotationState`), PDF, terms, when each fact happened, how often and
 * when it was last viewed, and the acceptance proof. Null when there is none with that id.
 *
 * @example
 * const quotation = await readQuotation(database, quotationId, options);
 */
export async function readQuotation(
  database: Kysely<WorkDatabase>,
  quotationId: string,
  options: Pick<WorkOptions, "currency">,
): Promise<Quotation | null> {
  const money = (value: string | number) => readMoney(value, options.currency);
  const row = await database
    .selectFrom("quotation")
    .innerJoin("job", "job.id", "quotation.job_id")
    .leftJoin("quotation_file", "quotation_file.quotation_id", "quotation.id")
    .leftJoin("quotation_terms", "quotation_terms.quotation_id", "quotation.id")
    .leftJoin("terms_version", "terms_version.id", "quotation_terms.terms_version_id")
    .leftJoin("quotation_declined", "quotation_declined.quotation_id", "quotation.id")
    .leftJoin("quotation_declined_reason", "quotation_declined_reason.quotation_declined_id", "quotation_declined.id")
    .select([
      "quotation.id",
      "quotation.job_id",
      "job.client_party_id",
      "quotation.version",
      "quotation.number",
      sql<string>`to_char(quotation.valid_until, 'YYYY-MM-DD')`.as("valid_until"),
      "quotation.created_at",
      "quotation.net_amount",
      "quotation.tax_amount",
      "quotation.total_amount",
      "quotation_file.file_id",
      "quotation_file.sha_256 as file_sha_256",
      "terms_version.id as terms_version_id",
      "terms_version.identifier as terms_identifier",
      "terms_version.locale_identifier as terms_locale_identifier",
      "terms_version.sha_256 as terms_sha_256",
      "terms_version.file_id as terms_file_id",
      "quotation_declined_reason.reason_text",
      factTime("quotation_sent").as("sent_at"),
      factTime("quotation_accepted").as("accepted_at"),
      factTime("quotation_declined").as("declined_at"),
      factTime("quotation_withdrawn").as("withdrawn_at"),
      factTime("quotation_expired").as("expired_at"),
      sql<number>`(select count(*)::integer from quotation_viewed where quotation_viewed.quotation_id = quotation.id)`.as(
        "viewed_count",
      ),
      sql<Date | null>`(select max(quotation_viewed.created_at) from quotation_viewed where quotation_viewed.quotation_id = quotation.id)`.as(
        "last_viewed_at",
      ),
    ])
    .where("quotation.id", "=", quotationId)
    .executeTakeFirst();
  if (!row) return null;
  const lines = await database
    .selectFrom("quotation_line")
    .innerJoin("item", "item.id", "quotation_line.item_id")
    .select([
      "quotation_line.id",
      "quotation_line.position",
      "quotation_line.item_id",
      "quotation_line.description",
      "quotation_line.quantity",
      "quotation_line.unit_amount",
      "quotation_line.gross_amount",
      "quotation_line.discount_amount",
      "quotation_line.job_discount_amount",
      "quotation_line.net_amount",
      "quotation_line.tax_rate_basis_points",
      "quotation_line.tax_amount",
      sql<QuotationUnit>`case
        when exists (select 1 from item_type_unit_meter where item_type_unit_meter.item_type_id = item.item_type_id) then 'meter'
        when exists (select 1 from item_type_unit_square_meter where item_type_unit_square_meter.item_type_id = item.item_type_id) then 'square-meter'
        else 'piece' end`.as("unit"),
    ])
    .where("quotation_line.quotation_id", "=", quotationId)
    .orderBy("quotation_line.position")
    .execute();
  const lineDiscounts = await database
    .selectFrom("quotation_line_discount")
    .innerJoin("quotation_line", "quotation_line.id", "quotation_line_discount.quotation_line_id")
    .select([
      "quotation_line_discount.quotation_line_id",
      "quotation_line_discount.description",
      "quotation_line_discount.amount",
    ])
    .where("quotation_line.quotation_id", "=", quotationId)
    .orderBy("quotation_line_discount.position")
    .execute();
  const discounts = await database
    .selectFrom("quotation_discount")
    .select(["description", "amount"])
    .where("quotation_id", "=", quotationId)
    .orderBy("position")
    .execute();
  const taxes = await database
    .selectFrom("quotation_tax")
    .select(["basis_points", "net_amount", "tax_amount"])
    .where("quotation_id", "=", quotationId)
    .orderBy("basis_points", "desc")
    .execute();
  const acceptance = await database
    .selectFrom("quotation_accepted")
    .innerJoin("quotation_accepted_by", "quotation_accepted_by.quotation_accepted_id", "quotation_accepted.id")
    .leftJoin("quotation_accepted_account", "quotation_accepted_account.quotation_accepted_id", "quotation_accepted.id")
    .leftJoin(
      "quotation_accepted_early_start",
      "quotation_accepted_early_start.quotation_accepted_id",
      "quotation_accepted.id",
    )
    .select([
      "quotation_accepted.typed_name",
      "quotation_accepted.ip_address",
      "quotation_accepted.user_agent",
      "quotation_accepted.terms_sha_256",
      "quotation_accepted.pdf_sha_256",
      "quotation_accepted.created_at",
      "quotation_accepted_by.name",
      "quotation_accepted_by.identifier",
      "quotation_accepted_by.email",
      "quotation_accepted_account.account_id",
      "quotation_accepted_early_start.id as early_start_id",
    ])
    .where("quotation_accepted.quotation_id", "=", quotationId)
    .executeTakeFirst();
  const sum = (pick: (line: (typeof lines)[number]) => string | number) =>
    money(lines.reduce((total, line) => total + Number(pick(line)), 0));
  return {
    id: row.id,
    jobId: row.job_id,
    clientPartyId: row.client_party_id,
    version: row.version,
    number: row.number,
    validUntil: row.valid_until,
    state: readQuotationState({
      sent: row.sent_at !== null,
      accepted: row.accepted_at !== null,
      declined: row.declined_at !== null,
      expired: row.expired_at !== null,
      withdrawn: row.withdrawn_at !== null,
    }),
    createdAt: row.created_at,
    amount: sum((line) => line.gross_amount),
    discount: sum((line) => line.discount_amount),
    jobDiscount: sum((line) => line.job_discount_amount),
    net: money(row.net_amount),
    tax: money(row.tax_amount),
    total: money(row.total_amount),
    lines: lines.map((line) => {
      const net = money(line.net_amount);
      const tax = money(line.tax_amount);
      return {
        id: line.id,
        position: line.position,
        itemId: line.item_id,
        description: line.description,
        quantity: String(Number(line.quantity)),
        unit: line.unit,
        unitAmount: money(line.unit_amount),
        amount: money(line.gross_amount),
        discounts: lineDiscounts
          .filter((discount) => discount.quotation_line_id === line.id)
          .map((discount) => ({ description: discount.description, amount: money(discount.amount) })),
        discount: money(line.discount_amount),
        jobDiscount: money(line.job_discount_amount),
        net,
        taxBasisPoints: line.tax_rate_basis_points,
        tax,
        total: money(net.amount + tax.amount),
      };
    }),
    discounts: discounts.map((discount) => ({ description: discount.description, amount: money(discount.amount) })),
    taxes: taxes.map((rate) => ({
      basisPoints: rate.basis_points,
      net: money(rate.net_amount),
      tax: money(rate.tax_amount),
      total: money(Number(rate.net_amount) + Number(rate.tax_amount)),
    })),
    file: row.file_id === null ? null : { fileId: row.file_id, sha256: row.file_sha_256! },
    terms:
      row.terms_version_id === null
        ? null
        : {
            termsVersionId: row.terms_version_id,
            identifier: row.terms_identifier!,
            localeIdentifier: row.terms_locale_identifier!,
            sha256: row.terms_sha_256!,
            fileId: row.terms_file_id!,
          },
    facts: {
      sentAt: row.sent_at,
      acceptedAt: row.accepted_at,
      declinedAt: row.declined_at,
      withdrawnAt: row.withdrawn_at,
      expiredAt: row.expired_at,
    },
    declineReason: row.reason_text,
    viewedCount: row.viewed_count,
    lastViewedAt: row.last_viewed_at,
    acceptance: acceptance
      ? {
          typedName: acceptance.typed_name,
          ipAddress: acceptance.ip_address,
          userAgent: acceptance.user_agent,
          termsSha256: acceptance.terms_sha_256,
          pdfSha256: acceptance.pdf_sha_256,
          name: acceptance.name,
          identifier: acceptance.identifier,
          email: acceptance.email,
          accountId: acceptance.account_id,
          earlyStart: acceptance.early_start_id !== null,
          acceptedAt: acceptance.created_at,
        }
      : null,
  };
}
