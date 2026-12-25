"use client";
import { Suspense, use, useMemo, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { EmptyState } from "@sharadox/interface-web-library/empty-state";
import { NumberField } from "@sharadox/interface-web-library/number-field";
import { Select } from "@sharadox/interface-web-library/select";
import { Skeleton } from "@sharadox/interface-web-library/skeleton";
import { TextField } from "@sharadox/interface-web-library/text-field";
import { useScreenAction } from "@sharadox/interface-web-library/screen-action";
import { MoneyField } from "@sharadox/money-web-library/money-field";
import { QuotationTotal } from "@sharadox/work-web-library/quotation-total";
import {
  explainWorkRefusal,
  localeTag,
  say,
  WORK_WORDS,
  writeMoney,
  writeQuantity,
  writeRate,
} from "@sharadox/work-web-library/work-words";
import styles from "./index.module.scss";
import type { ScreenAnswer } from "@sharadox/interface-web-library/screen-action/type";
import type { Money } from "@sharadox/money-web-library/money/type";
import type { Item } from "@sharadox/work-web-library/item-select/type";
import type { Discount } from "@sharadox/work-web-library/job-select/type";
import type { QuotationEditorProperties } from "@sharadox/work-web-library/quotation-editor/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** The words a screen action needs, in the locale. */
function useWords(locale: WorkLocale) {
  return useScreenAction(
    useMemo(
      () => ({
        done: say(WORK_WORDS.common.done, locale),
        failed: say(WORK_WORDS.common.failed, locale),
        explain: (refusal: { reason: string }) => explainWorkRefusal(refusal, locale),
      }),
      [locale],
    ),
  );
}

/** The two number fields' stepper words (the steppers are off: the words are still required). */
const STEPPER = { decrease: "−", increase: "+" };

/** One line: its description, quantity, unit price (edited in place) and VAT rate, and Remove. */
function EditorLine({
  locale,
  currency,
  item,
  editable,
  onPriceSet,
  onItemRemove,
  onRemoved,
}: Pick<QuotationEditorProperties, "locale" | "currency" | "onPriceSet" | "onItemRemove"> & {
  item: Item;
  editable: boolean;
  onRemoved: (removed: boolean) => void;
}) {
  const run = useWords(locale);
  const [price, setPrice] = useState(item.unitPrice);
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState<Money | null>(null);
  const [pending, setPending] = useState<"price" | "remove" | null>(null);
  // The server's refusal of the last price, on its field while the form stays open as typed.
  const [priceError, setPriceError] = useState<string | null>(null);
  /** Shows the price at once, the form open and waiting: done, it closes; refused, the old price is back and it stays. */
  const save = async () => {
    if (!typed) return;
    const before = price;
    let answer = null as ScreenAnswer;
    setPrice(typed);
    setPriceError(null);
    setPending("price");
    const done = await run(
      async () => (answer = await onPriceSet(item.id, typed)),
      say(WORK_WORDS.quotation.priceSet, locale),
    );
    setPending(null);
    if (done) setEditing(false);
    else {
      setPrice(before);
      setPriceError(answer && explainWorkRefusal(answer, locale));
    }
  };
  const remove = async () => {
    onRemoved(true);
    if (!(await run(() => onItemRemove(item.id), say(WORK_WORDS.quotation.itemRemoved, locale)))) onRemoved(false);
  };
  const saving = say(WORK_WORDS.common.saving, locale);
  return (
    <article className={styles.line} aria-labelledby={`line-${item.id}`}>
      <Card
        action={
          editable &&
          !editing && (
            <div className={styles.actions}>
              <Button
                look="secondary"
                icon="pencil"
                onClick={() => {
                  setPriceError(null);
                  setEditing(true);
                }}
              >
                {say(WORK_WORDS.quotation.editPrice, locale)}
              </Button>
              <Button look="secondary" icon="trash" onClick={remove}>
                {say(WORK_WORDS.common.remove, locale)}
              </Button>
            </div>
          )
        }
      >
        <div className={styles.body}>
          <h3 id={`line-${item.id}`} className={styles.name}>
            {item.description}
          </h3>
          <div className={styles.values}>
            <span>{writeQuantity(item.quantity, item.unit, locale)}</span>
            <span>{price ? writeMoney(price, locale) : say(WORK_WORDS.quotation.noPrice, locale)}</span>
            {item.taxRate && (
              <span>
                {say(WORK_WORDS.quotation.vat, locale)} {writeRate(item.taxRate.basisPoints, locale)}
              </span>
            )}
          </div>
          {editing && (
            <form
              className={styles.form}
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <MoneyField
                label={say(WORK_WORDS.quotation.unitPrice, locale)}
                currency={currency}
                locale={localeTag(locale)}
                defaultValue={price ?? undefined}
                onValueChange={setTyped}
                invalidError={say(WORK_WORDS.quotation.priceInvalid, locale)}
                required
                error={priceError}
              />
              <div className={styles.actions}>
                <Button type="button" look="secondary" onClick={() => setEditing(false)}>
                  {say(WORK_WORDS.common.cancel, locale)}
                </Button>
                <Button type="submit" pending={pending === "price"} pendingLabel={saving}>
                  {say(WORK_WORDS.common.save, locale)}
                </Button>
              </div>
            </form>
          )}
        </div>
      </Card>
    </article>
  );
}

/** The lines, with Add Item. */
function EditorLines({
  locale,
  currency,
  items,
  itemTypes,
  editable,
  onItemAdd,
  onItemRemove,
  onPriceSet,
}: Pick<
  QuotationEditorProperties,
  "locale" | "currency" | "items" | "itemTypes" | "onItemAdd" | "onItemRemove" | "onPriceSet"
> & { editable: boolean }) {
  const run = useWords(locale);
  const list = use(items).filter((item) => !item.canceled);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [itemType, setItemType] = useState(itemTypes[0]?.identifier ?? "");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const shown = list.filter((item) => !removed.has(item.id));
  const add = async () => {
    // The description is required by its field; the quantity, a number field, is checked here.
    if (quantity === null) return;
    setPending(true);
    const done = await run(
      () => onItemAdd({ itemType, description: description.trim(), quantity }),
      say(WORK_WORDS.quotation.itemAdded, locale),
    );
    setPending(false);
    if (done) {
      setAdding(false);
      setDescription("");
      setQuantity(null);
    }
  };
  return (
    <>
      {shown.length === 0 ? (
        <EmptyState title={say(WORK_WORDS.job.noItems, locale)} description={say(WORK_WORDS.job.noItemsText, locale)} />
      ) : (
        shown.map((item) => (
          <EditorLine
            key={item.id}
            locale={locale}
            currency={currency}
            item={item}
            editable={editable}
            onPriceSet={onPriceSet}
            onItemRemove={onItemRemove}
            onRemoved={(gone) => {
              const next = new Set(removed);
              if (gone) next.add(item.id);
              else next.delete(item.id);
              setRemoved(next);
            }}
          />
        ))
      )}
      {editable && itemTypes.length > 0 && (
        <div className={styles.actions}>
          <Button look="secondary" icon="plus" onClick={() => setAdding(true)}>
            {say(WORK_WORDS.quotation.addItem, locale)}
          </Button>
        </div>
      )}
      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        title={say(WORK_WORDS.quotation.addItem, locale)}
        closeLabel={say(WORK_WORDS.common.close, locale)}
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <Select
            label={say(WORK_WORDS.quotation.itemType, locale)}
            options={itemTypes.map(({ identifier, name }) => ({ value: identifier, label: name }))}
            value={itemType}
            onChange={setItemType}
          />
          <TextField
            label={say(WORK_WORDS.quotation.description, locale)}
            value={description}
            required
            maxLength={500}
            onChange={(event) => setDescription(event.target.value)}
          />
          <NumberField
            label={say(WORK_WORDS.quotation.quantity, locale)}
            words={STEPPER}
            stepper={false}
            min={0}
            step={0.001}
            decimals={3}
            locale={localeTag(locale)}
            value={quantity}
            onChange={setQuantity}
          />
          <div className={styles.actions}>
            <Button type="button" look="secondary" onClick={() => setAdding(false)}>
              {say(WORK_WORDS.common.cancel, locale)}
            </Button>
            <Button type="submit" pending={pending} pendingLabel={say(WORK_WORDS.common.saving, locale)}>
              {say(WORK_WORDS.common.add, locale)}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** The job's discounts, with Add Discount. */
function EditorDiscounts({
  locale,
  currency,
  discounts,
  editable,
  onDiscountAdd,
  onDiscountRemove,
}: Pick<QuotationEditorProperties, "locale" | "currency" | "discounts" | "onDiscountAdd" | "onDiscountRemove"> & {
  editable: boolean;
}) {
  const run = useWords(locale);
  const list = use(discounts);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<"percentage" | "amount">("percentage");
  const [description, setDescription] = useState("");
  const [percentage, setPercentage] = useState<number | null>(null);
  const [amount, setAmount] = useState<Money | null>(null);
  const [pending, setPending] = useState(false);
  const remove = async (discount: Discount) => {
    setRemoved((current) => new Set([...current, discount.id]));
    const kept = await run(() => onDiscountRemove(discount.id), say(WORK_WORDS.quotation.discountRemoved, locale));
    if (!kept) setRemoved((current) => new Set([...current].filter((id) => id !== discount.id)));
  };
  const add = async () => {
    // The description and the amount are required by their fields; the percentage, a number field, is checked here.
    const text = description.trim();
    let action: () => Promise<ScreenAnswer>;
    if (kind === "percentage") {
      if (percentage === null) return;
      action = () => onDiscountAdd({ description: text, basisPoints: Math.round(percentage * 100) });
    } else {
      if (!amount) return;
      action = () => onDiscountAdd({ description: text, amount: amount.amount });
    }
    setPending(true);
    const done = await run(action, say(WORK_WORDS.quotation.discountAdded, locale));
    setPending(false);
    if (done) {
      setAdding(false);
      setDescription("");
      setPercentage(null);
      setAmount(null);
    }
  };
  const shown = list.filter((discount) => !removed.has(discount.id));
  return (
    <>
      {shown.length > 0 && (
        <ul className={styles.discounts}>
          {shown.map((discount) => (
            <li key={discount.id} className={styles.discount}>
              <span className={styles.name}>{discount.description}</span>
              <span className={styles.soft}>
                {discount.basisPoints === null
                  ? writeMoney(discount.amount!, locale)
                  : writeRate(discount.basisPoints, locale)}
              </span>
              {editable && (
                <Button look="secondary" icon="trash" onClick={() => remove(discount)}>
                  {say(WORK_WORDS.common.remove, locale)}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <div className={styles.actions}>
          <Button look="secondary" icon="plus" onClick={() => setAdding(true)}>
            {say(WORK_WORDS.quotation.addDiscount, locale)}
          </Button>
        </div>
      )}
      <Dialog
        open={adding}
        onClose={() => setAdding(false)}
        title={say(WORK_WORDS.quotation.addDiscount, locale)}
        closeLabel={say(WORK_WORDS.common.close, locale)}
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <div className={styles.kinds} role="group" aria-label={say(WORK_WORDS.quotation.kind, locale)}>
            {(["percentage", "amount"] as const).map((option) => (
              <Button
                key={option}
                type="button"
                look={kind === option ? "primary" : "secondary"}
                aria-pressed={kind === option}
                onClick={() => setKind(option)}
              >
                {say(
                  option === "percentage" ? WORK_WORDS.quotation.percentage : WORK_WORDS.quotation.fixedAmount,
                  locale,
                )}
              </Button>
            ))}
          </div>
          <TextField
            label={say(WORK_WORDS.quotation.description, locale)}
            value={description}
            required
            maxLength={200}
            onChange={(event) => setDescription(event.target.value)}
          />
          {kind === "percentage" ? (
            <NumberField
              label={say(WORK_WORDS.quotation.percentage, locale)}
              words={STEPPER}
              stepper={false}
              min={0}
              max={100}
              step={0.01}
              locale={localeTag(locale)}
              suffix="%"
              value={percentage}
              onChange={setPercentage}
            />
          ) : (
            <MoneyField
              label={say(WORK_WORDS.quotation.amount, locale)}
              currency={currency}
              locale={localeTag(locale)}
              onValueChange={setAmount}
              invalidError={say(WORK_WORDS.quotation.priceInvalid, locale)}
              required
            />
          )}
          <div className={styles.actions}>
            <Button type="button" look="secondary" onClick={() => setAdding(false)}>
              {say(WORK_WORDS.common.cancel, locale)}
            </Button>
            <Button type="submit" pending={pending} pendingLabel={say(WORK_WORDS.common.saving, locale)}>
              {say(WORK_WORDS.common.add, locale)}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/** The totals and Send, which waits until every line has a price. */
function EditorTotals({
  locale,
  totals,
  editable,
  onSend,
}: Pick<QuotationEditorProperties, "locale" | "totals" | "onSend"> & { editable: boolean }) {
  const run = useWords(locale);
  const value = use(totals);
  const [pending, setPending] = useState(false);
  const send = async () => {
    setPending(true);
    await run(onSend, say(WORK_WORDS.quotation.sent, locale));
    setPending(false);
  };
  return (
    <>
      {value ? (
        <QuotationTotal locale={locale} totals={value} />
      ) : (
        <span className={styles.soft}>{say(WORK_WORDS.refusal["item-unpriced"], locale)}</span>
      )}
      {editable && (
        <div className={styles.actions}>
          <Button
            icon="email"
            disabled={!value}
            pending={pending}
            pendingLabel={say(WORK_WORDS.common.saving, locale)}
            onClick={send}
          >
            {say(WORK_WORDS.quotation.send, locale)}
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * The staff's quotation editor for a job not yet accepted: its lines (each with its quantity, unit price, edited in
 * place with Edit Price, Save and Cancel, its VAT rate and Remove), Add Item (item type, description, quantity), the
 * job's discounts (a percentage or a fixed amount) with Add Discount and Remove, the totals with VAT per rate, and
 * Send once every line has a price. Prices and removals show at once and go back when refused; each part has its card
 * with a skeleton while its data is on its way. `editable={false}` shows the same read-only.
 *
 * @example
 * <QuotationEditor locale="pt" currency="EUR" items={…} totals={…} discounts={…} itemTypes={types} onSend={send} … />
 */
export function QuotationEditor({ editable = true, ...properties }: QuotationEditorProperties) {
  const { locale } = properties;
  const loading = <Skeleton label={say(WORK_WORDS.common.loading, locale)} shape="lines" lines={3} />;
  return (
    <div className={styles.editor}>
      <section className={styles.section}>
        <h2 className={styles.heading}>{say(WORK_WORDS.quotation.lines, locale)}</h2>
        <p className={styles.description}>{say(WORK_WORDS.quotation.linesText, locale)}</p>
        <Suspense fallback={loading}>
          <EditorLines {...properties} editable={editable} />
        </Suspense>
      </section>
      <section className={styles.section}>
        <h2 className={styles.heading}>{say(WORK_WORDS.quotation.discounts, locale)}</h2>
        <p className={styles.description}>{say(WORK_WORDS.quotation.discountsText, locale)}</p>
        <Suspense fallback={loading}>
          <EditorDiscounts {...properties} editable={editable} />
        </Suspense>
      </section>
      <section className={styles.section}>
        <h2 className={styles.heading}>{say(WORK_WORDS.quotation.totals, locale)}</h2>
        <p className={styles.description}>{say(WORK_WORDS.quotation.totalsText, locale)}</p>
        <Card>
          <Suspense fallback={loading}>
            <EditorTotals {...properties} editable={editable} />
          </Suspense>
        </Card>
      </section>
    </div>
  );
}
