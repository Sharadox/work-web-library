"use client";
import Link from "next/link";
import { Suspense, use, useMemo, useState } from "react";
import { ActionMenu } from "@sharadox/interface-web-library/action-menu";
import { Button } from "@sharadox/interface-web-library/button";
import { Card } from "@sharadox/interface-web-library/card";
import { Dialog } from "@sharadox/interface-web-library/dialog";
import { EmptyState } from "@sharadox/interface-web-library/empty-state";
import { PendingMark } from "@sharadox/interface-web-library/pending-mark";
import { Skeleton } from "@sharadox/interface-web-library/skeleton";
import { StatusBadge } from "@sharadox/interface-web-library/status-badge";
import { TextArea } from "@sharadox/interface-web-library/text-area";
import { useScreenAction } from "@sharadox/interface-web-library/screen-action";
import { NOTE_MAXIMUM_LENGTH } from "@sharadox/work-web-library/work";
import { explainWorkRefusal, say, STATE_TONES, WORK_WORDS, writeDay } from "@sharadox/work-web-library/work-words";
import styles from "./index.module.scss";
import type { ScreenAnswer } from "@sharadox/interface-web-library/screen-action/type";
import type { Feed, FeedEntry } from "@sharadox/work-web-library/feed-order/type";
import type { FeedViewProperties } from "@sharadox/work-web-library/feed-view/type";
import type { OpenTaskState } from "@sharadox/work-web-library/task-state/type";
import type { TimeEntry } from "@sharadox/work-web-library/time-entry/type";

/** The feed's sections, in the order shown. */
const SECTIONS = ["now", "next", "onHold", "assignedToOthers"] as const;
type Section = (typeof SECTIONS)[number];

/** Each section's id, for a side menu to glide to. */
const SECTION_IDS: Record<Section, string> = {
  now: "now",
  next: "next",
  onHold: "on-hold",
  assignedToOthers: "assigned-to-others",
};

/** A task's state as shown, after the person's changes: "finished" leaves the feed. */
type Shown = OpenTaskState | "finished";

/** Where a task goes once its state changed. */
const SECTION_OF: Record<OpenTaskState, Section> = {
  started: "now",
  ready: "now",
  blocked: "next",
  scheduled: "next",
  "on-hold": "onHold",
};

/** No timer: one promise, so reading it never suspends again. */
const NO_TIMER: Promise<TimeEntry | null> = Promise.resolve(null);

/** The sections' headings while the feed is on its way, each with a skeleton. */
function FeedSkeleton({ locale }: Pick<FeedViewProperties, "locale">) {
  return (
    <div className={styles.feed}>
      {SECTIONS.map((section) => (
        <section key={section} id={SECTION_IDS[section]} className={styles.section}>
          <h2 className={styles.heading}>{say(WORK_WORDS.feed[section], locale)}</h2>
          <Skeleton label={say(WORK_WORDS.common.loading, locale)} shape="cards" rows={2} />
        </section>
      ))}
    </div>
  );
}

/** The feed once it is there, with the person's changes shown at once. */
function LoadedFeed({ locale, feed, names, timer, jobHref, renderMaterials, ...actions }: FeedViewProperties) {
  const given: Feed = use(feed);
  const running = use(timer ?? NO_TIMER);
  const words = useMemo(
    () => ({
      done: say(WORK_WORDS.common.done, locale),
      failed: say(WORK_WORDS.common.failed, locale),
      explain: (refusal: { reason: string }) => explainWorkRefusal(refusal, locale),
    }),
    [locale],
  );
  const run = useScreenAction(words);
  const [states, setStates] = useState<Readonly<Record<string, Shown>>>({});
  const [first, setFirst] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [timing, setTiming] = useState<Pick<TimeEntry, "taskId"> | null>(running);
  const [holding, setHolding] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [noting, setNoting] = useState<string | null>(null);
  const [note, setNote] = useState("");

  /** Shows a change at once, runs it, and takes it back when refused. */
  const change = async (key: string, show: () => () => void, action: () => Promise<ScreenAnswer>, done: string) => {
    const restore = show();
    setPending(key);
    const kept = await run(action, done);
    setPending(null);
    if (!kept) restore();
  };
  const transition = (taskId: string, state: Shown, action: () => Promise<ScreenAnswer>, done: string) =>
    change(
      `${taskId}:${state}`,
      () => {
        const before = states;
        setStates({ ...states, [taskId]: state });
        return () => setStates(before);
      },
      action,
      done,
    );

  const all = [...given.now, ...given.next, ...given.onHold];
  const placed: Record<Section, FeedEntry[]> = { now: [], next: [], onHold: [], assignedToOthers: [] };
  for (const entry of all) {
    const state = states[entry.task.id] ?? entry.task.state;
    if (state === "finished") continue;
    placed[SECTION_OF[state]].push({ ...entry, task: { ...entry.task, state } });
  }
  placed.assignedToOthers = given.assignedToOthers;
  const firstIndex = placed.now.findIndex((entry) => entry.task.id === first);
  if (firstIndex > 0) placed.now.unshift(...placed.now.splice(firstIndex, 1));
  const name = (entry: FeedEntry) => names.taskTypes[entry.task.taskTypeId] ?? entry.task.taskTypeId;
  const timedEntry = timing && all.find((entry) => entry.task.id === timing.taskId);

  const card = (entry: FeedEntry, section: Section) => {
    const { task } = entry;
    const id = task.id;
    const busy = (state: string) => pending === `${id}:${state}`;
    const buttons = [];
    if (section !== "assignedToOthers") {
      if (task.state === "ready")
        buttons.push(
          <Button
            key="start"
            pending={busy("started")}
            pendingLabel={say(WORK_WORDS.common.saving, locale)}
            onClick={() => transition(id, "started", () => actions.onStart(id), say(WORK_WORDS.feed.started, locale))}
          >
            {say(WORK_WORDS.feed.start, locale)}
          </Button>,
        );
      if (task.state === "ready" || task.state === "started")
        buttons.push(
          <Button
            key="hold"
            look="secondary"
            onClick={() => {
              setReason("");
              setHolding(id);
            }}
          >
            {say(WORK_WORDS.feed.holdButton, locale)}
          </Button>,
        );
      if (task.state === "ready" || task.state === "started")
        buttons.push(
          <Button
            key="finish"
            look={task.state === "started" ? "primary" : "secondary"}
            pending={busy("finished")}
            pendingLabel={say(WORK_WORDS.common.saving, locale)}
            onClick={() =>
              transition(id, "finished", () => actions.onFinish(id), say(WORK_WORDS.feed.finished, locale))
            }
          >
            {say(WORK_WORDS.feed.finish, locale)}
          </Button>,
        );
      if (task.state === "started" && actions.onTimerStart && !timing)
        buttons.push(
          <Button
            key="timer"
            look="secondary"
            icon="clock"
            pending={pending === `${id}:timer`}
            pendingLabel={say(WORK_WORDS.common.saving, locale)}
            onClick={() =>
              change(
                `${id}:timer`,
                () => {
                  setTiming({ taskId: id });
                  return () => setTiming(null);
                },
                () => actions.onTimerStart!(id),
                say(WORK_WORDS.timer.startedTimer, locale),
              )
            }
          >
            {say(WORK_WORDS.timer.start, locale)}
          </Button>,
        );
      if (task.state === "on-hold")
        buttons.push(
          <Button
            key="resume"
            pending={busy("ready")}
            pendingLabel={say(WORK_WORDS.common.saving, locale)}
            onClick={() => transition(id, "ready", () => actions.onResume(id), say(WORK_WORDS.feed.resumed, locale))}
          >
            {say(WORK_WORDS.feed.resume, locale)}
          </Button>,
        );
      else {
        const more = [
          ...(actions.onPutFirst
            ? [
                {
                  key: "first",
                  label: say(WORK_WORDS.feed.putFirst, locale),
                  onSelect: () =>
                    change(
                      `${id}:first`,
                      () => {
                        const before = first;
                        setFirst(id);
                        return () => setFirst(before);
                      },
                      () => actions.onPutFirst!(id),
                      say(WORK_WORDS.feed.putFirstDone, locale),
                    ),
                },
              ]
            : []),
          ...(actions.onNoteAdd
            ? [
                {
                  key: "note",
                  label: say(WORK_WORDS.feed.noteAdd, locale),
                  onSelect: () => {
                    setNote("");
                    setNoting(id);
                  },
                },
              ]
            : []),
        ];
        if (more.length > 0)
          buttons.push(<ActionMenu key="more" label={say(WORK_WORDS.feed.more, locale)} items={more} />);
      }
    }
    return (
      <article key={id} className={styles.task} aria-labelledby={`task-${id}`}>
        {/* Its actions after its details: beside them where there is room, under them on a phone (never above the
        task's name, as a card's own action would be). */}
        <Card>
          <div className={styles.layout}>
            <div className={styles.body}>
              <h3 id={`task-${id}`} className={styles.name}>
                {name(entry)}
              </h3>
              {task.itemId && names.items[task.itemId] && (
                <span className={styles.detail}>{names.items[task.itemId]}</span>
              )}
              <div className={styles.badges}>
                <StatusBadge tone={STATE_TONES.task[task.state]}>
                  {say(WORK_WORDS.taskState[task.state], locale)}
                </StatusBadge>
                {pending === `${id}:note` && <PendingMark label={say(WORK_WORDS.common.saving, locale)} />}
                {entry.urgent && <StatusBadge tone="danger">{say(WORK_WORDS.feed.urgent, locale)}</StatusBadge>}
                {entry.deadline && (
                  <span className={styles.detail}>
                    {say(WORK_WORDS.feed.due, locale)} {writeDay(entry.deadline, locale)}
                  </span>
                )}
                {jobHref ? (
                  <Link className={styles.job} href={`${jobHref}${task.jobId}`}>
                    {say(WORK_WORDS.job.job, locale)} {task.jobNumber}
                  </Link>
                ) : (
                  <span className={styles.detail}>
                    {say(WORK_WORDS.job.job, locale)} {task.jobNumber}
                  </span>
                )}
              </div>
              {entry.blockers.length > 0 && (
                <span className={styles.detail}>
                  {say(WORK_WORDS.feed.waitsFor, locale)}:{" "}
                  {[...new Set(entry.blockers.map(({ kind }) => say(WORK_WORDS.blocker[kind], locale)))].join(", ")}
                </span>
              )}
              {renderMaterials?.(task)}
            </div>
          </div>
          {buttons.length > 0 && (
            <div className={styles.actions} data-task-actions="">
              {buttons}
            </div>
          )}
        </Card>
      </article>
    );
  };

  const empty = SECTIONS.every((section) => placed[section].length === 0);
  return (
    <div className={styles.feed}>
      {timing && actions.onTimerStop && (
        <section className={styles.timer} aria-label={say(WORK_WORDS.timer.label, locale)}>
          <StatusBadge tone="accent">{say(WORK_WORDS.timer.running, locale)}</StatusBadge>
          <span className={styles.name}>{timedEntry ? name(timedEntry) : say(WORK_WORDS.timer.label, locale)}</span>
          <Button
            look="secondary"
            pending={pending === "timer:stop"}
            pendingLabel={say(WORK_WORDS.common.saving, locale)}
            onClick={() =>
              change(
                "timer:stop",
                () => {
                  const before = timing;
                  setTiming(null);
                  return () => setTiming(before);
                },
                actions.onTimerStop!,
                say(WORK_WORDS.timer.stopped, locale),
              )
            }
          >
            {say(WORK_WORDS.timer.stop, locale)}
          </Button>
        </section>
      )}
      {empty ? (
        <EmptyState
          title={say(WORK_WORDS.feed.empty, locale)}
          description={say(WORK_WORDS.feed.emptyText, locale)}
          headingLevel={2}
        />
      ) : (
        SECTIONS.filter((section) => placed[section].length > 0).map((section) => (
          <section key={section} id={SECTION_IDS[section]} className={styles.section}>
            <h2 className={styles.heading}>{say(WORK_WORDS.feed[section], locale)}</h2>
            <div className={styles.list}>{placed[section].map((entry) => card(entry, section))}</div>
          </section>
        ))
      )}
      <Dialog
        open={holding !== null}
        onClose={() => setHolding(null)}
        title={say(WORK_WORDS.feed.hold, locale)}
        closeLabel={say(WORK_WORDS.common.close, locale)}
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const id = holding!;
            // The field is required; a reason of spaces alone is the server's to refuse (`reason-invalid`).
            const text = reason.trim();
            setHolding(null);
            void transition(id, "on-hold", () => actions.onHold(id, text), say(WORK_WORDS.feed.held, locale));
          }}
        >
          <TextArea
            label={say(WORK_WORDS.feed.holdReason, locale)}
            value={reason}
            required
            maxLength={2000}
            onChange={(event) => setReason(event.target.value)}
          />
          <div className={styles.actions}>
            <Button type="button" look="secondary" onClick={() => setHolding(null)}>
              {say(WORK_WORDS.common.cancel, locale)}
            </Button>
            <Button type="submit">{say(WORK_WORDS.common.save, locale)}</Button>
          </div>
        </form>
      </Dialog>
      <Dialog
        open={noting !== null}
        onClose={() => setNoting(null)}
        title={say(WORK_WORDS.feed.noteAdd, locale)}
        closeLabel={say(WORK_WORDS.common.close, locale)}
      >
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const id = noting!;
            // The field is required; a note of spaces alone is the server's to refuse (`note-invalid`).
            const text = note.trim();
            setNoting(null);
            void change(
              `${id}:note`,
              // The note isn't drawn on the feed: the form closes at once, and opens again, text kept, when refused.
              () => () => setNoting(id),
              () => actions.onNoteAdd!(id, text),
              say(WORK_WORDS.feed.noteAdded, locale),
            );
          }}
        >
          <TextArea
            label={say(WORK_WORDS.feed.note, locale)}
            value={note}
            required
            maxLength={NOTE_MAXIMUM_LENGTH}
            onChange={(event) => setNote(event.target.value)}
          />
          <div className={styles.actions}>
            <Button type="button" look="secondary" onClick={() => setNoting(null)}>
              {say(WORK_WORDS.common.cancel, locale)}
            </Button>
            <Button type="submit">{say(WORK_WORDS.common.save, locale)}</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

/**
 * A person's feed of tasks (the role feed): Now (started, then ready), Next (blocked, with what each waits for, and
 * scheduled soon), On Hold and Assigned to Others, in the feed's priority order; each task's state, item, job and due
 * day, and its materials as the page draws them (`renderMaterials`); Start, Finish, Resume, and in its "More" menu Put
 * First (to the top at once; only with `onPutFirst`), Add Note (asking for the note, with a loader on the card while it
 * saves and the form back, text kept, when refused; only with `onNoteAdd`) and Put on Hold (asking why); and the timer bar with the running
 * task and Stop Timer (Start Timer on a started task). Each section has an id for a side menu (`now`, `next`,
 * `on-hold`, `assigned-to-others`). Every change shows at once with
 * a loader on its button, a notification once answered, and goes back when refused. While the feed is on its way, its
 * sections with skeletons.
 *
 * @example
 * <FeedView locale="en" feed={readFeed(database, caller, options)} names={names} timer={readTimer()} onStart={start} … />
 */
export function FeedView(properties: FeedViewProperties) {
  return (
    <Suspense fallback={<FeedSkeleton locale={properties.locale} />}>
      <LoadedFeed {...properties} />
    </Suspense>
  );
}
