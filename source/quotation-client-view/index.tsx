"use client";
import Link from "next/link";
import { Suspense, use, useMemo, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Checkbox } from "@sharadox/interface-web-library/checkbox";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { Skeleton } from "@sharadox/interface-web-library/skeleton";
import { StatusBadge } from "@sharadox/interface-web-library/status-badge";
import { TextArea } from "@sharadox/interface-web-library/text-area";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useScreenAction } from "@sharadox/interface-web-library/screen-action";
import { QuotationTotal } from "@sharadox/work-web-library/quotation-total";
import {
  explainWorkRefusal,
  say,
  STATE_TONES,
  WORK_WORDS,
  writeDay,
  writeMoney,
  writeQuantity,
  writeRate,
} from "@sharadox/work-web-library/work-words";
import styles from "./index.module.scss";
import type { Quotation } from "@sharadox/work-web-library/quotation-read/type";
import type { QuotationState } from "@sharadox/work-web-library/quotation-state/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** The fact that closed a quotation in each closed state. */
const CLOSING_FACTS = {
  accepted: "acceptedAt",
  declined: "declinedAt",
  withdrawn: "withdrawnAt",
  expired: "expiredAt",
} as const;

/**
 * How a quotation that can't be answered ended, and on which day (the fact's UTC day; one just answered here, today),
 * or that it can no longer be answered when it isn't closed.
 */
function writeClosed(state: QuotationState, facts: Quotation["facts"], locale: WorkLocale): string {
  if (!Object.hasOwn(CLOSING_FACTS, state)) return say(WORK_WORDS.quotation.answered, locale);
  const closed = state as keyof typeof CLOSING_FACTS;
  const moment = new Date(facts[CLOSING_FACTS[closed]] ?? Date.now());
  return say(WORK_WORDS.quotation.closedOn[closed], locale).replace(
    "{day}",
    writeDay(moment.toISOString().slice(0, 10), locale),
  );
}
import type { QuotationClientViewProperties } from "@sharadox/work-web-library/quotation-client-view/type";

/** The quotation once it is there, with its answer. */
function LoadedQuotation({
  locale,
  quotation,
  termsHref,
  pdfHref,
  documentName,
  onAccept,
  onDecline,
}: QuotationClientViewProperties) {
  const value = use(quotation);
  const run = useScreenAction(
    useMemo(
      () => ({
        done: say(WORK_WORDS.common.done, locale),
        failed: say(WORK_WORDS.common.failed, locale),
        explain: (refusal: { reason: string }) => explainWorkRefusal(refusal, locale),
      }),
      [locale],
    ),
  );
  const [state, setState] = useState<QuotationState>(value.state);
  const [typedName, setTypedName] = useState("");
  const [terms, setTerms] = useState(false);
  const [earlyStart, setEarlyStart] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState<"accept" | "decline" | null>(null);
  const answer = async (next: QuotationState, action: () => ReturnType<typeof onAccept>, done: string) => {
    setState(next);
    setPending(next === "accepted" ? "accept" : "decline");
    if (!(await run(action, done))) setState("sent");
    setPending(null);
  };
  const name = typedName.trim();
  const saving = say(WORK_WORDS.common.saving, locale);
  return (
    <>
      <Card>
        <div className={styles.header}>
          <h2 className={styles.title}>
            {documentName ?? say(WORK_WORDS.quotation.quotation, locale)} {value.number}
          </h2>
          <StatusBadge tone={STATE_TONES.quotation[state]}>{say(WORK_WORDS.quotationState[state], locale)}</StatusBadge>
          <span className={styles.soft}>
            {say(WORK_WORDS.quotation.validUntil, locale)} {writeDay(value.validUntil, locale)}
          </span>
        </div>
        <div className={styles.scroll}>
          <table className={styles.lines}>
            <thead>
              <tr>
                <th scope="col">{say(WORK_WORDS.quotation.description, locale)}</th>
                <th scope="col">{say(WORK_WORDS.quotation.quantity, locale)}</th>
                <th scope="col">{say(WORK_WORDS.quotation.unitPrice, locale)}</th>
                <th scope="col">{say(WORK_WORDS.quotation.vat, locale)}</th>
                <th scope="col">{say(WORK_WORDS.quotation.net, locale)}</th>
              </tr>
            </thead>
            <tbody>
              {value.lines.map((line) => (
                <tr key={line.id}>
                  <td>
                    <span className={styles.description}>{line.description}</span>
                    {line.discounts.map((discount) => (
                      <span key={discount.description} className={styles.soft}>
                        {discount.description} −{writeMoney(discount.amount, locale)}
                      </span>
                    ))}
                  </td>
                  <td>{writeQuantity(line.quantity, line.unit, locale)}</td>
                  <td>{writeMoney(line.unitAmount, locale)}</td>
                  <td>{writeRate(line.taxBasisPoints, locale)}</td>
                  <td>{writeMoney(line.net, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <QuotationTotal locale={locale} totals={value} />
        <div className={styles.links}>
          {/* The terms and the PDF open beside the page, so what is typed in the answer stays. They are files (often on the
              files' own origin), so they are never prefetched: a prefetch would be refused by CORS. */}
          {termsHref && (
            <Link href={termsHref} prefetch={false} target="_blank" rel="noopener noreferrer" className={styles.link}>
              {say(WORK_WORDS.quotation.terms, locale)}
            </Link>
          )}
          {pdfHref && (
            <Link href={pdfHref} prefetch={false} target="_blank" rel="noopener noreferrer" className={styles.link}>
              {say(WORK_WORDS.quotation.pdf, locale)}
            </Link>
          )}
        </div>
      </Card>
      {state === "sent" ? (
        <Card
          title={say(WORK_WORDS.quotation.accept, locale)}
          description={say(WORK_WORDS.quotation.acceptText, locale)}
        >
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault();
              void answer(
                "accepted",
                () => onAccept({ typedName: name, earlyStart }),
                say(WORK_WORDS.quotation.accepted, locale),
              );
            }}
          >
            <TextField
              label={say(WORK_WORDS.quotation.typedName, locale)}
              hint={say(WORK_WORDS.quotation.typedNameHint, locale)}
              autoComplete="name"
              maxLength={200}
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
            />
            <Checkbox
              label={say(WORK_WORDS.quotation.acceptTerms, locale)}
              checked={terms}
              onChange={(event) => setTerms(event.target.checked)}
            />
            <Checkbox
              label={say(WORK_WORDS.quotation.earlyStart, locale)}
              checked={earlyStart}
              onChange={(event) => setEarlyStart(event.target.checked)}
            />
            <div className={styles.actions}>
              <Button type="button" look="secondary" onClick={() => setDeclining(true)}>
                {say(WORK_WORDS.quotation.decline, locale)}
              </Button>
              <Button type="submit" disabled={!name || !terms} pending={pending === "accept"} pendingLabel={saving}>
                {say(WORK_WORDS.quotation.accept, locale)}
              </Button>
            </div>
          </form>
        </Card>
      ) : (
        pending === null && <p className={styles.soft}>{writeClosed(state, value.facts, locale)}</p>
      )}
      <Dialog
        open={declining}
        onClose={() => setDeclining(false)}
        title={say(WORK_WORDS.quotation.declineTitle, locale)}
        closeLabel={say(WORK_WORDS.common.close, locale)}
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            setDeclining(false);
            const text = reason.trim() || null;
            void answer("declined", () => onDecline(text), say(WORK_WORDS.quotation.declined, locale));
          }}
        >
          <TextArea
            label={say(WORK_WORDS.quotation.reason, locale)}
            maxLength={2000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className={styles.actions}>
            <Button type="button" look="secondary" onClick={() => setDeclining(false)}>
              {say(WORK_WORDS.common.cancel, locale)}
            </Button>
            <Button type="submit">{say(WORK_WORDS.quotation.declineConfirm, locale)}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/**
 * The client's view of a quotation: its number, state and last valid day; its lines (description with each discount,
 * quantity, unit price, VAT rate, net) in a table that scrolls on its own on narrow screens; the totals with VAT per
 * rate; links to the terms and the PDF (opened beside the page; each only when given); and, while it is sent, the
 * answer: Accept, once the full name is typed and the terms ticked (with the early start choice), or Decline with an
 * optional reason. The answer shows at once, with a notification, and goes back when refused (the refusal in words).
 * Once closed, how it ended and on which day ("You accepted this quotation on 4 January 2027."). While on its way,
 * its card with a skeleton.
 *
 * @example
 * <QuotationClientView locale="pt" quotation={readQuotation(…)} termsHref="/pt/termos" onAccept={accept} onDecline={decline} />
 */
export function QuotationClientView(properties: QuotationClientViewProperties) {
  const { locale } = properties;
  return (
    <div className={styles.view}>
      <Suspense
        fallback={
          <Card title={say(WORK_WORDS.quotation.quotation, locale)} description={null}>
            <Skeleton label={say(WORK_WORDS.common.loading, locale)} shape="lines" lines={5} />
          </Card>
        }
      >
        <LoadedQuotation {...properties} />
      </Suspense>
    </div>
  );
}
