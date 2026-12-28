import type { Kysely } from "kysely";
import { inTransaction } from "@sharadox/database-web-library/transaction";
import { checkQuotationFacts } from "@sharadox/work-web-library/quotation-fact-check";
import { createJobTasks } from "@sharadox/work-web-library/job-task-create";
import { findQuotation } from "@sharadox/work-web-library/quotation-find";
import { checkQuotationJob } from "@sharadox/work-web-library/quotation-job-check";
import { checkQuotationTransition } from "@sharadox/work-web-library/quotation-state";
import { currentDay } from "@sharadox/work-web-library/work";
import { translateDatabaseErrors } from "@sharadox/work-web-library/work-error-translate";
import { WorkRefusal } from "@sharadox/work-web-library/work-refusal";
import type {
  QuotationAccepted,
  QuotationAcceptInput,
  QuotationAcceptOptions,
} from "@sharadox/work-web-library/quotation-accept/type";
import type { WorkDatabase } from "@sharadox/work-web-library/work-database/type";

/**
 * Accepts a sent quotation for its client and stores the proof: `quotation_accepted` (the typed name, address, browser,
 * and the SHA-256 of the terms and of the PDF the client saw), `quotation_accepted_by` (the Account as it was),
 * `quotation_accepted_account` (the live link) and, when asked, `quotation_accepted_early_start`; makes the job's
 * tasks (`createJobTasks`: every active item's and the job's own, optional ones aside); then calls
 * `options.onAccepted` in the same transaction. Allowed while sent and until the end of `valid_until` in the
 * company's time zone. Refuses `quotation-missing`, `quotation-expired`, `quotation-not-sent`, `job-canceled`,
 * `quotation-incomplete` (no PDF or no terms), `acceptance-invalid` (a blank or too long text) and `account-missing`.
 *
 * @example
 * await acceptQuotation(database, { quotationId, accountId, person, typedName, ipAddress, userAgent, earlyStart: false }, {
 *   ...options,
 *   onAccepted: (transaction, { jobId }) => createPaymentRequests(transaction, jobId),
 * });
 */
export async function acceptQuotation(
  database: Kysely<WorkDatabase>,
  { quotationId, accountId, person, typedName, ipAddress, userAgent, earlyStart }: QuotationAcceptInput,
  options: QuotationAcceptOptions,
): Promise<QuotationAccepted> {
  return translateDatabaseErrors(
    () =>
      inTransaction(database, async (transaction) => {
        const quotation = await findQuotation(transaction, quotationId, { lock: true });
        if (quotation.state === "expired" || (quotation.state === "sent" && quotation.validUntil < currentDay(options)))
          throw new WorkRefusal("quotation-expired", { quotationId, validUntil: quotation.validUntil });
        const refusal = checkQuotationTransition(quotation.state, "accept");
        if (refusal) throw new WorkRefusal(refusal, { quotationId, state: quotation.state });
        await checkQuotationJob(transaction, quotation.jobId);
        const proof = await transaction
          .selectFrom("quotation")
          .leftJoin("quotation_file", "quotation_file.quotation_id", "quotation.id")
          .leftJoin("quotation_terms", "quotation_terms.quotation_id", "quotation.id")
          .leftJoin("terms_version", "terms_version.id", "quotation_terms.terms_version_id")
          .select(["quotation_file.sha_256 as pdf", "terms_version.sha_256 as terms"])
          .where("quotation.id", "=", quotationId)
          .executeTakeFirstOrThrow();
        if (proof.pdf === null || proof.terms === null)
          throw new WorkRefusal("quotation-incomplete", {
            quotationId,
            file: proof.pdf !== null,
            terms: proof.terms !== null,
          });
        const { id } = await transaction
          .insertInto("quotation_accepted")
          .values({
            quotation_id: quotationId,
            typed_name: typedName.trim(),
            ip_address: ipAddress.trim(),
            user_agent: userAgent.trim(),
            terms_sha_256: proof.terms,
            pdf_sha_256: proof.pdf,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto("quotation_accepted_by")
          .values({
            quotation_accepted_id: id,
            name: person.name.trim(),
            identifier: person.identifier.trim(),
            email: person.email.trim(),
          })
          .execute();
        await transaction
          .insertInto("quotation_accepted_account")
          .values({ quotation_accepted_id: id, account_id: accountId })
          .execute();
        if (earlyStart)
          await transaction
            .insertInto("quotation_accepted_early_start")
            .values({ quotation_accepted_id: id })
            .execute();
        await checkQuotationFacts(transaction);
        const taskIds = await createJobTasks(transaction, quotation.jobId);
        const accepted = { quotationId, jobId: quotation.jobId, taskIds };
        await options.onAccepted?.(transaction, accepted);
        return accepted;
      }),
    { "23514": "acceptance-invalid", "23503": "account-missing" },
  );
}
