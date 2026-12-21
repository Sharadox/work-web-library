import { WORK_WORDS, say, writeMoney, writeRate } from "@sharadox/work-web-library/work-words";
import { classNames } from "@sharadox/web-library/class-name";
import styles from "./index.module.scss";
import type { QuotationTotalProperties } from "@sharadox/work-web-library/quotation-total/type";

/**
 * A quotation's totals: the subtotal, the discounts (items' and the job's together, when there are any), the net, the
 * VAT of each rate on its base, and the total, as a description list.
 *
 * @example
 * <QuotationTotal locale="pt" totals={quotation} />
 */
export function QuotationTotal({ locale, totals }: QuotationTotalProperties) {
  const discount = totals.discount.amount + totals.jobDiscount.amount;
  const vat = say(WORK_WORDS.quotation.vat, locale);
  return (
    <dl className={styles.totals}>
      <div className={styles.row}>
        <dt>{say(WORK_WORDS.quotation.subtotal, locale)}</dt>
        <dd>{writeMoney(totals.amount, locale)}</dd>
      </div>
      {discount > 0 && (
        <div className={styles.row}>
          <dt>{say(WORK_WORDS.quotation.discount, locale)}</dt>
          <dd>−{writeMoney({ amount: discount, currency: totals.amount.currency }, locale)}</dd>
        </div>
      )}
      <div className={styles.row}>
        <dt>{say(WORK_WORDS.quotation.net, locale)}</dt>
        <dd>{writeMoney(totals.net, locale)}</dd>
      </div>
      {totals.taxes.map((rate) => (
        <div key={rate.basisPoints} className={styles.row}>
          <dt>
            {vat} {writeRate(rate.basisPoints, locale)} {say(WORK_WORDS.quotation.on, locale)}{" "}
            {writeMoney(rate.net, locale)}
          </dt>
          <dd>{writeMoney(rate.tax, locale)}</dd>
        </div>
      ))}
      <div className={classNames(styles.row, styles.total)}>
        <dt>{say(WORK_WORDS.quotation.total, locale)}</dt>
        <dd>{writeMoney(totals.total, locale)}</dd>
      </div>
    </dl>
  );
}
