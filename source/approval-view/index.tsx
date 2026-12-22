"use client";
import { Suspense, use, useMemo, useState } from "react";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { EmptyState } from "@sharadox/interface-web-library/empty-state";
import { Skeleton } from "@sharadox/interface-web-library/skeleton";
import { StatusBadge } from "@sharadox/interface-web-library/status-badge";
import { TextArea } from "@sharadox/interface-web-library/text-area";
import { useScreenAction } from "@sharadox/interface-web-library/screen-action";
import { explainWorkRefusal, say, STATE_TONES, WORK_WORDS, writeMoney } from "@sharadox/work-web-library/work-words";
import styles from "./index.module.scss";
import type { ScreenAnswer } from "@sharadox/interface-web-library/screen-action/type";
import type { Money } from "@sharadox/money-web-library/money/type";
import type { ApprovalState } from "@sharadox/work-web-library/approval-state/type";
import type { ChangeOrder } from "@sharadox/work-web-library/change-order/type";
import type { ApprovalViewProperties } from "@sharadox/work-web-library/approval-view/type";
import type { WorkLocale } from "@sharadox/work-web-library/work-words/type";

/** A change order's difference with its sign: "+€67.65", "−€20.00". */
function writeDifference(money: Money, locale: WorkLocale): string {
  const written = writeMoney({ ...money, amount: Math.abs(money.amount) }, locale);
  if (money.amount > 0) return `+${written}`;
  return money.amount < 0 ? `−${written}` : written;
}

/** What a change order adds, removes and reprices, and the job's total before and after. */
function ChangeOrderDetail({ locale, changeOrder }: { locale: WorkLocale; changeOrder: ChangeOrder }) {
  const unknown = say(WORK_WORDS.approval.unknownTotal, locale);
  const groups = [
    {
      title: WORK_WORDS.approval.added,
      rows: changeOrder.addedItems.map((item) => ({
        id: item.itemId,
        description: item.description,
        value: `${item.quantity} × ${writeMoney(item.unitAmount, locale)} = ${writeMoney(item.lineAmount, locale)}`,
      })),
    },
    {
      title: WORK_WORDS.approval.removed,
      rows: changeOrder.removedItems.map((item) => ({
        id: item.itemId,
        description: item.description,
        value: `−${writeMoney(item.lineAmount, locale)}`,
      })),
    },
    {
      title: WORK_WORDS.approval.repriced,
      rows: changeOrder.repricedItems.map((item) => ({
        id: item.itemId,
        description: item.description,
        value: `${writeMoney(item.unitAmountBefore, locale)} → ${writeMoney(item.unitAmountAfter, locale)}`,
      })),
    },
  ].filter((group) => group.rows.length > 0);
  const totals = [
    [WORK_WORDS.approval.totalBefore, changeOrder.totalBefore && writeMoney(changeOrder.totalBefore, locale)],
    [WORK_WORDS.approval.totalAfter, changeOrder.totalAfter && writeMoney(changeOrder.totalAfter, locale)],
    [WORK_WORDS.approval.difference, changeOrder.difference && writeDifference(changeOrder.difference, locale)],
  ] as const;
  return (
    <div className={styles.change}>
      {groups.map((group) => (
        <div key={group.title.en} className={styles.group}>
          <h4 className={styles.label}>{say(group.title, locale)}</h4>
          <ul className={styles.rows}>
            {group.rows.map((row) => (
              <li key={row.id} className={styles.row}>
                <span>{row.description}</span>
                <span className={styles.value}>{row.value}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <dl className={styles.totals}>
        {totals.map(([label, value]) => (
          <div key={label.en} className={styles.row}>
            <dt>{say(label, locale)}</dt>
            <dd className={styles.value}>{value ?? unknown}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The approvals once they are there, with their answers shown at once. */
function LoadedApprovals({
  locale,
  approvals,
  audience = "staff",
  onApprove,
  onReject,
  onSend,
  onWithdraw,
}: ApprovalViewProperties) {
  const client = audience === "client";
  // The client never sees what isn't asked of them yet, nor what was taken back.
  const list = use(approvals).filter(
    ({ approval }) => !client || (approval.state !== "draft" && approval.state !== "withdrawn"),
  );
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
  const [states, setStates] = useState<Readonly<Record<string, ApprovalState>>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const change = async (
    approvalId: string,
    state: ApprovalState,
    action: () => Promise<ScreenAnswer>,
    done: string,
  ) => {
    setStates((current) => ({ ...current, [approvalId]: state }));
    setPending(`${approvalId}:${state}`);
    const kept = await run(action, done);
    setPending(null);
    if (!kept)
      setStates((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== approvalId)));
  };
  if (list.length === 0)
    return (
      <EmptyState
        title={say(WORK_WORDS.approval.noApprovals, locale)}
        description={say(
          client ? WORK_WORDS.approval.noApprovalsClientText : WORK_WORDS.approval.noApprovalsText,
          locale,
        )}
      />
    );
  const saving = say(WORK_WORDS.common.saving, locale);
  return (
    <>
      {list.map(({ approval, changeOrder }) => {
        const id = approval.id;
        const state = states[id] ?? approval.state;
        const busy = (next: ApprovalState) => pending === `${id}:${next}`;
        const buttons = [];
        if (state === "sent" && onReject)
          buttons.push(
            <Button
              key="reject"
              look="secondary"
              onClick={() => {
                setComment("");
                setRejecting(id);
              }}
            >
              {say(WORK_WORDS.approval.reject, locale)}
            </Button>,
          );
        if (state === "sent" && onApprove)
          buttons.push(
            <Button
              key="approve"
              pending={busy("approved")}
              pendingLabel={saving}
              onClick={() => change(id, "approved", () => onApprove(id), say(WORK_WORDS.approval.approved, locale))}
            >
              {say(WORK_WORDS.approval.approve, locale)}
            </Button>,
          );
        if ((state === "draft" || state === "sent") && onWithdraw)
          buttons.push(
            <Button
              key="withdraw"
              look="secondary"
              pending={busy("withdrawn")}
              pendingLabel={saving}
              onClick={() => change(id, "withdrawn", () => onWithdraw(id), say(WORK_WORDS.approval.withdrawn, locale))}
            >
              {say(WORK_WORDS.approval.withdraw, locale)}
            </Button>,
          );
        if (state === "draft" && onSend)
          buttons.push(
            <Button
              key="send"
              pending={busy("sent")}
              pendingLabel={saving}
              onClick={() => change(id, "sent", () => onSend(id), say(WORK_WORDS.approval.sentDone, locale))}
            >
              {say(WORK_WORDS.approval.send, locale)}
            </Button>,
          );
        return (
          <article key={id} className={styles.approval} aria-labelledby={`approval-${id}`}>
            <Card>
              <div className={styles.body}>
                <h3 id={`approval-${id}`} className={styles.title}>
                  {approval.title}
                </h3>
                <div className={styles.badges}>
                  <StatusBadge tone="neutral">{say(WORK_WORDS.approval.kind[approval.kind], locale)}</StatusBadge>
                  <StatusBadge tone={STATE_TONES.approval[state]}>
                    {say(
                      client && state === "sent" ? WORK_WORDS.approval.waitingForYou : WORK_WORDS.approvalState[state],
                      locale,
                    )}
                  </StatusBadge>
                </div>
                {approval.description && <p className={styles.text}>{approval.description}</p>}
                {changeOrder && <ChangeOrderDetail locale={locale} changeOrder={changeOrder} />}
                {buttons.length > 0 && <div className={styles.actions}>{buttons}</div>}
              </div>
            </Card>
          </article>
        );
      })}
      <Dialog
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={say(WORK_WORDS.approval.rejectTitle, locale)}
        closeLabel={say(WORK_WORDS.common.close, locale)}
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const id = rejecting!;
            const text = comment.trim();
            setRejecting(null);
            void change(id, "rejected", () => onReject!(id, text), say(WORK_WORDS.approval.rejected, locale));
          }}
        >
          <TextArea
            label={say(WORK_WORDS.approval.comment, locale)}
            required
            maxLength={2000}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <div className={styles.actions}>
            <Button type="button" look="secondary" onClick={() => setRejecting(null)}>
              {say(WORK_WORDS.common.cancel, locale)}
            </Button>
            <Button type="submit">{say(WORK_WORDS.approval.reject, locale)}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

/**
 * A job's approvals (materials, samples, designs and change orders): each one's title, kind, state and description;
 * a change order's added, removed and repriced items with the job's total before, after and the difference (or "Not
 * yet known" while an item has no price); and the actions given: the client's Approve and Reject (asking why), the
 * staff's Send to Client and Withdraw. For the client (`audience="client"`), never a draft nor a withdrawn one, and
 * what waits is waiting for their answer. Each answer shows at once and goes back when refused. While on its way, the
 * heading with a skeleton.
 *
 * @example
 * <ApprovalView locale="pt" approvals={readApprovals()} onApprove={approve} onReject={reject} />
 */
export function ApprovalView(properties: ApprovalViewProperties) {
  const { locale } = properties;
  return (
    <section className={styles.view}>
      <h2 className={styles.heading}>{say(WORK_WORDS.approval.approvals, locale)}</h2>
      <Suspense fallback={<Skeleton label={say(WORK_WORDS.common.loading, locale)} shape="cards" rows={2} />}>
        <LoadedApprovals {...properties} />
      </Suspense>
    </section>
  );
}
