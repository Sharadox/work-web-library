import { formatMoney } from "@sharadox/money-web-library/money-format";
import type { Money } from "@sharadox/money-web-library/money/type";
import type { ApprovalState } from "@sharadox/work-web-library/approval-state/type";
import type { ItemState } from "@sharadox/work-web-library/item-state/type";
import type { JobState } from "@sharadox/work-web-library/job-state/type";
import type { QuotationState } from "@sharadox/work-web-library/quotation-state/type";
import type { BlockerKind, TaskState } from "@sharadox/work-web-library/task-state/type";
import type { WorkLocale, WorkText } from "@sharadox/work-web-library/work-words/type";

/** A tone of a state's badge. */
type Tone = "neutral" | "accent" | "info" | "planned" | "progress" | "success" | "warning" | "danger";

/**
 * Every word of the work screens, in English and European Portuguese: Title Case for labels, buttons and headings
 * (Portuguese with its small words in lowercase), sentences for the rest. Nothing here names a company.
 */
export const WORK_WORDS = {
  common: {
    add: { en: "Add", pt: "Adicionar" },
    remove: { en: "Remove", pt: "Remover" },
    save: { en: "Save", pt: "Guardar" },
    saving: { en: "Saving…", pt: "A guardar…" },
    cancel: { en: "Cancel", pt: "Cancelar" },
    close: { en: "Close", pt: "Fechar" },
    done: { en: "Done.", pt: "Feito." },
    failed: { en: "That didn't work. Please try again.", pt: "Não resultou. Tente novamente." },
    loading: { en: "Loading…", pt: "A carregar…" },
    none: { en: "None", pt: "Nenhum" },
    actions: { en: "Actions", pt: "Ações" },
  },
  feed: {
    title: { en: "My Work", pt: "O Meu Trabalho" },
    now: { en: "Now", pt: "Agora" },
    next: { en: "Next", pt: "A Seguir" },
    onHold: { en: "On Hold", pt: "Em Espera" },
    assignedToOthers: { en: "Assigned to Others", pt: "Atribuídas a Outros" },
    empty: { en: "Nothing Here", pt: "Nada Aqui" },
    emptyText: {
      en: "Tasks show here when they are yours to do.",
      pt: "As tarefas aparecem aqui quando forem suas para fazer.",
    },
    start: { en: "Start", pt: "Começar" },
    started: { en: "Started.", pt: "Começada." },
    finish: { en: "Finish", pt: "Terminar" },
    finished: { en: "Finished.", pt: "Terminada." },
    hold: { en: "Put on Hold", pt: "Pôr em Espera" },
    holdButton: { en: "Hold", pt: "Pausar" },
    held: { en: "Put on hold.", pt: "Posta em espera." },
    holdReason: { en: "Why Is It on Hold?", pt: "Porque Fica em Espera?" },
    resume: { en: "Resume", pt: "Retomar" },
    resumed: { en: "Resumed.", pt: "Retomada." },
    putFirst: { en: "Put First", pt: "Pôr em Primeiro" },
    putFirstDone: { en: "Put first.", pt: "Posta em primeiro." },
    urgent: { en: "Urgent", pt: "Urgente" },
    due: { en: "Due", pt: "Prazo" },
    waitsFor: { en: "Waits For", pt: "Espera por" },
    more: { en: "More", pt: "Mais" },
    noteAdd: { en: "Add Note", pt: "Adicionar Nota" },
    note: { en: "Note", pt: "Nota" },
    noteAdded: { en: "Note added.", pt: "Nota adicionada." },
  },
  timer: {
    label: { en: "Timer", pt: "Cronómetro" },
    running: { en: "Running", pt: "A Contar" },
    start: { en: "Start Timer", pt: "Iniciar Cronómetro" },
    stop: { en: "Stop Timer", pt: "Parar Cronómetro" },
    stopped: { en: "Timer stopped.", pt: "Cronómetro parado." },
    startedTimer: { en: "Timer started.", pt: "Cronómetro iniciado." },
  },
  job: {
    job: { en: "Job", pt: "Trabalho" },
    items: { en: "Items", pt: "Artigos" },
    tasks: { en: "Tasks", pt: "Tarefas" },
    jobTasks: { en: "Job Tasks", pt: "Tarefas do Trabalho" },
    noItems: { en: "No Items Yet", pt: "Ainda sem Artigos" },
    noItemsText: { en: "The job's items show here once added.", pt: "Os artigos do trabalho aparecem aqui." },
    noTasks: { en: "No tasks yet.", pt: "Ainda sem tarefas." },
    start: { en: "Starts", pt: "Início" },
    deadline: { en: "Deadline", pt: "Prazo" },
    estimate: { en: "Estimated Finish", pt: "Conclusão Prevista" },
    progress: { en: "Tasks Done", pt: "Tarefas Feitas" },
    of: { en: "of", pt: "de" },
  },
  quotation: {
    quotation: { en: "Quotation", pt: "Orçamento" },
    lines: { en: "Lines", pt: "Linhas" },
    linesText: {
      en: "Each thing the client pays for: what it is, how many, its price and its VAT.",
      pt: "Cada coisa que o cliente paga: o que é, quantas, o seu preço e o seu IVA.",
    },
    description: { en: "Description", pt: "Descrição" },
    quantity: { en: "Quantity", pt: "Quantidade" },
    itemType: { en: "Item Type", pt: "Tipo de Artigo" },
    unitPrice: { en: "Unit Price", pt: "Preço Unitário" },
    amount: { en: "Amount", pt: "Valor" },
    editPrice: { en: "Edit Price", pt: "Editar Preço" },
    noPrice: { en: "No Price", pt: "Sem Preço" },
    priceInvalid: { en: "Type an Amount, Like 12.50.", pt: "Escreva um Valor, como 12,50." },
    addItem: { en: "Add Item", pt: "Adicionar Artigo" },
    itemAdded: { en: "Item added.", pt: "Artigo adicionado." },
    itemRemoved: { en: "Item removed.", pt: "Artigo removido." },
    priceSet: { en: "Price saved.", pt: "Preço guardado." },
    discounts: { en: "Discounts", pt: "Descontos" },
    discountsText: {
      en: "Money taken off the whole quotation, as an amount or a percentage.",
      pt: "Dinheiro descontado em todo o orçamento, como um valor ou uma percentagem.",
    },
    addDiscount: { en: "Add Discount", pt: "Adicionar Desconto" },
    discountAdded: { en: "Discount added.", pt: "Desconto adicionado." },
    discountRemoved: { en: "Discount removed.", pt: "Desconto removido." },
    percentage: { en: "Percentage", pt: "Percentagem" },
    fixedAmount: { en: "Fixed Amount", pt: "Valor Fixo" },
    kind: { en: "Kind", pt: "Tipo" },
    subtotal: { en: "Subtotal", pt: "Subtotal" },
    discount: { en: "Discount", pt: "Desconto" },
    net: { en: "Net", pt: "Valor sem IVA" },
    vat: { en: "VAT", pt: "IVA" },
    on: { en: "on", pt: "sobre" },
    total: { en: "Total", pt: "Total" },
    totals: { en: "Totals", pt: "Totais" },
    totalsText: {
      en: "What the client pays in the end: before VAT, the VAT, and the total.",
      pt: "O que o cliente paga no fim: sem IVA, o IVA, e o total.",
    },
    send: { en: "Send", pt: "Enviar" },
    sent: { en: "Quotation sent.", pt: "Orçamento enviado." },
    validUntil: { en: "Valid Until", pt: "Válido até" },
    pdf: { en: "Download PDF", pt: "Descarregar PDF" },
    terms: { en: "Terms and Conditions", pt: "Termos e Condições" },
    acceptTerms: {
      en: "I have read and accept the terms and conditions.",
      pt: "Li e aceito os termos e condições.",
    },
    typedName: { en: "Your Full Name", pt: "O Seu Nome Completo" },
    typedNameHint: {
      en: "Typing your name signs your acceptance.",
      pt: "Escrever o seu nome assina a sua aceitação.",
    },
    earlyStart: {
      en: "Start the work before the withdrawal period ends.",
      pt: "Começar o trabalho antes do fim do prazo de livre resolução.",
    },
    accept: { en: "Accept", pt: "Aceitar" },
    acceptText: {
      en: "If you agree with the quotation above, type your name and accept it, and the work can be planned. You can also decline it.",
      pt: "Se concorda com o orçamento acima, escreva o seu nome e aceite-o, e o trabalho pode ser planeado. Também o pode recusar.",
    },
    accepted: { en: "Quotation accepted. Thank you.", pt: "Orçamento aceite. Obrigado." },
    decline: { en: "Decline", pt: "Recusar" },
    declined: { en: "Quotation declined.", pt: "Orçamento recusado." },
    declineTitle: { en: "Decline the Quotation", pt: "Recusar o Orçamento" },
    reason: { en: "Reason (Optional)", pt: "Motivo (Opcional)" },
    declineConfirm: { en: "Decline", pt: "Recusar" },
    answered: { en: "This quotation can no longer be answered.", pt: "Este orçamento já não pode ser respondido." },
    /** How a closed quotation ended, on its day (`{day}`). */
    closedOn: {
      accepted: { en: "You accepted this quotation on {day}.", pt: "Aceitou este orçamento a {day}." },
      declined: { en: "You declined this quotation on {day}.", pt: "Recusou este orçamento a {day}." },
      withdrawn: { en: "This quotation was withdrawn on {day}.", pt: "Este orçamento foi retirado a {day}." },
      expired: { en: "This quotation expired on {day}.", pt: "Este orçamento expirou a {day}." },
    },
  },
  approval: {
    approvals: { en: "Approvals", pt: "Aprovações" },
    noApprovals: { en: "No Approvals", pt: "Sem Aprovações" },
    noApprovalsText: {
      en: "Materials, samples, designs and changes to approve show here.",
      pt: "Materiais, amostras, desenhos e alterações a aprovar aparecem aqui.",
    },
    noApprovalsClientText: {
      en: "What we ask you to approve (materials, samples, designs, changes) shows here.",
      pt: "O que lhe pedirmos para aprovar (materiais, amostras, desenhos, alterações) aparece aqui.",
    },
    waitingForYou: { en: "Waiting for Your Answer", pt: "À Espera da Sua Resposta" },
    approve: { en: "Approve", pt: "Aprovar" },
    approved: { en: "Approved.", pt: "Aprovado." },
    reject: { en: "Reject", pt: "Rejeitar" },
    rejected: { en: "Rejected.", pt: "Rejeitado." },
    rejectTitle: { en: "Reject the Approval", pt: "Rejeitar a Aprovação" },
    comment: { en: "Why?", pt: "Porquê?" },
    send: { en: "Send to Client", pt: "Enviar ao Cliente" },
    sentDone: { en: "Sent to the client.", pt: "Enviado ao cliente." },
    withdraw: { en: "Withdraw", pt: "Retirar" },
    withdrawn: { en: "Withdrawn.", pt: "Retirado." },
    changeOrder: { en: "Change Order", pt: "Alteração" },
    added: { en: "Added", pt: "Adicionados" },
    removed: { en: "Removed", pt: "Removidos" },
    repriced: { en: "New Prices", pt: "Novos Preços" },
    totalBefore: { en: "Total Before", pt: "Total Antes" },
    totalAfter: { en: "Total After", pt: "Total Depois" },
    difference: { en: "Difference", pt: "Diferença" },
    unknownTotal: { en: "Not yet known", pt: "Ainda por saber" },
    kind: {
      material: { en: "Material", pt: "Material" },
      sample: { en: "Sample", pt: "Amostra" },
      design: { en: "Design", pt: "Desenho" },
      "change-order": { en: "Change Order", pt: "Alteração" },
    },
  },
  unit: {
    piece: { en: "pcs", pt: "un." },
    unit: { en: "pcs", pt: "un." },
    meter: { en: "m", pt: "m" },
    "square-meter": { en: "m²", pt: "m²" },
  },
  blocker: {
    dependency: { en: "Another Task", pt: "Outra Tarefa" },
    material: { en: "Material", pt: "Material" },
    approval: { en: "Approval", pt: "Aprovação" },
    payment: { en: "Payment", pt: "Pagamento" },
    appointment: { en: "Appointment", pt: "Marcação" },
  } satisfies Record<BlockerKind, WorkText>,
  taskState: {
    ready: { en: "Ready", pt: "Pronta" },
    started: { en: "Started", pt: "Começada" },
    blocked: { en: "Blocked", pt: "Bloqueada" },
    scheduled: { en: "Scheduled", pt: "Agendada" },
    "on-hold": { en: "On Hold", pt: "Em Espera" },
    finished: { en: "Finished", pt: "Terminada" },
    canceled: { en: "Canceled", pt: "Cancelada" },
  } satisfies Record<TaskState, WorkText>,
  itemState: {
    waiting: { en: "Waiting", pt: "Em Espera" },
    "in-progress": { en: "In Progress", pt: "Em Curso" },
    blocked: { en: "Blocked", pt: "Bloqueado" },
    done: { en: "Done", pt: "Feito" },
    "pending-change": { en: "Pending Change", pt: "Alteração Pendente" },
    canceled: { en: "Canceled", pt: "Cancelado" },
  } satisfies Record<ItemState, WorkText>,
  jobState: {
    draft: { en: "Draft", pt: "Rascunho" },
    quoted: { en: "Quoted", pt: "Orçamentado" },
    accepted: { en: "Accepted", pt: "Aceite" },
    booked: { en: "Booked", pt: "Agendado" },
    "in-progress": { en: "In Progress", pt: "Em Curso" },
    delivered: { en: "Delivered", pt: "Entregue" },
    closed: { en: "Closed", pt: "Fechado" },
    canceled: { en: "Canceled", pt: "Cancelado" },
  } satisfies Record<JobState, WorkText>,
  quotationState: {
    draft: { en: "Draft", pt: "Rascunho" },
    sent: { en: "Sent", pt: "Enviado" },
    accepted: { en: "Accepted", pt: "Aceite" },
    declined: { en: "Declined", pt: "Recusado" },
    expired: { en: "Expired", pt: "Expirado" },
    withdrawn: { en: "Withdrawn", pt: "Retirado" },
  } satisfies Record<QuotationState, WorkText>,
  approvalState: {
    draft: { en: "Draft", pt: "Rascunho" },
    sent: { en: "Waiting for the Client", pt: "À Espera do Cliente" },
    approved: { en: "Approved", pt: "Aprovado" },
    rejected: { en: "Rejected", pt: "Rejeitado" },
    withdrawn: { en: "Withdrawn", pt: "Retirado" },
  } satisfies Record<ApprovalState, WorkText>,
  refusal: {
    "caller-missing": { en: "Please sign in again.", pt: "Inicie sessão novamente." },
    "task-blocked": { en: "This task is waiting for something else.", pt: "Esta tarefa está à espera de outra coisa." },
    "task-scheduled": { en: "This task can't start yet.", pt: "Esta tarefa ainda não pode começar." },
    "task-started": { en: "This task has already started.", pt: "Esta tarefa já começou." },
    "task-on-hold": { en: "This task is on hold.", pt: "Esta tarefa está em espera." },
    "task-finished": { en: "This task is already finished.", pt: "Esta tarefa já está terminada." },
    "task-canceled": { en: "This task was canceled.", pt: "Esta tarefa foi cancelada." },
    "task-not-on-hold": { en: "This task isn't on hold.", pt: "Esta tarefa não está em espera." },
    "task-missing": { en: "This task no longer exists.", pt: "Esta tarefa já não existe." },
    "note-invalid": {
      en: "Write the note, up to 10,000 characters.",
      pt: "Escreva a nota, até 10 000 caracteres.",
    },
    "reason-invalid": { en: "Please say why, in a few words.", pt: "Diga porquê, em poucas palavras." },
    "time-entry-running": { en: "A timer is already running.", pt: "Já há um cronómetro a contar." },
    "time-entry-not-running": { en: "No timer is running.", pt: "Nenhum cronómetro está a contar." },
    "quotation-expired": { en: "This quotation has expired.", pt: "Este orçamento expirou." },
    "quotation-not-sent": {
      en: "This quotation can't be answered now.",
      pt: "Este orçamento não pode ser respondido agora.",
    },
    "acceptance-invalid": { en: "Please type your full name.", pt: "Escreva o seu nome completo." },
    "item-unpriced": { en: "Every item needs a price first.", pt: "Todos os artigos precisam primeiro de um preço." },
    "job-empty": { en: "Add an item first.", pt: "Adicione primeiro um artigo." },
    "terms-missing": { en: "Choose the terms first.", pt: "Escolha primeiro os termos." },
    "job-accepted": {
      en: "This job is accepted: change it with a change order.",
      pt: "Este trabalho está aceite: altere-o com uma alteração.",
    },
    "approval-not-sent": {
      en: "This approval can't be answered now.",
      pt: "Esta aprovação não pode ser respondida agora.",
    },
    "approval-comment-invalid": { en: "Please say why, in a few words.", pt: "Diga porquê, em poucas palavras." },
    "quotation-incomplete": {
      en: "This quotation can't be accepted online yet: we are completing it. Please try again later or contact us.",
      pt: "Este orçamento ainda não pode ser aceite online: estamos a completá-lo. Tente mais tarde ou contacte-nos.",
    },
    "quotation-missing": { en: "This quotation no longer exists.", pt: "Este orçamento já não existe." },
    "quotation-not-draft": { en: "This quotation was already sent.", pt: "Este orçamento já foi enviado." },
    "quotation-not-open": {
      en: "This quotation is already answered or closed.",
      pt: "Este orçamento já está respondido ou fechado.",
    },
    "quotation-not-expired": { en: "This quotation hasn't expired.", pt: "Este orçamento não expirou." },
    "validity-invalid": {
      en: "The days it stays valid must be a whole number from 0 to 3650.",
      pt: "Os dias de validade têm de ser um número inteiro de 0 a 3650.",
    },
    "valid-until-invalid": {
      en: "The new last day must be today or later.",
      pt: "O novo último dia tem de ser hoje ou depois.",
    },
    "job-missing": { en: "This job no longer exists.", pt: "Este trabalho já não existe." },
    "job-canceled": { en: "This job was canceled.", pt: "Este trabalho foi cancelado." },
    "approval-missing": { en: "This approval no longer exists.", pt: "Esta aprovação já não existe." },
    "approval-not-draft": { en: "This approval was already sent.", pt: "Esta aprovação já foi enviada." },
    "approval-not-open": {
      en: "This approval is already answered or closed.",
      pt: "Esta aprovação já está respondida ou fechada.",
    },
    "change-order-missing": { en: "This change no longer exists.", pt: "Esta alteração já não existe." },
  },
};

/**
 * A text in the locale.
 *
 * @example
 * say(WORK_WORDS.feed.start, "pt"); // "Começar"
 */
export function say(text: WorkText, locale: WorkLocale): string {
  return text[locale];
}

/** A refusal's machine reason (`task-blocked`), as against one an application already put in words. */
const IDENTIFIER = /^[a-z0-9-]*$/;

/**
 * The words of a refusal's reason (a work function's), the reason itself when the application already put it in
 * words (anything but a kebab-case identifier: a sentence), or else the generic "That didn't work".
 *
 * @example
 * explainWorkRefusal({ reason: "task-blocked" }, "en"); // "This task is waiting for something else."
 * explainWorkRefusal({ reason: "Please sign in again." }, "en"); // "Please sign in again."
 */
export function explainWorkRefusal({ reason }: { reason: string }, locale: WorkLocale): string {
  const known = (WORK_WORDS.refusal as Record<string, WorkText>)[reason];
  if (known) return known[locale];
  return IDENTIFIER.test(reason) ? WORK_WORDS.common.failed[locale] : reason;
}

/** The locale's language tag for numbers, money and dates. */
const TAGS = { en: "en-GB", pt: "pt-PT" } as const satisfies Record<WorkLocale, string>;

/**
 * The locale's language tag, for the pieces that take one (`MoneyField`, `NumberField`).
 *
 * @example
 * localeTag("pt"); // "pt-PT"
 */
export function localeTag(locale: WorkLocale): string {
  return TAGS[locale];
}

/**
 * An amount written the locale's way.
 *
 * @example
 * writeMoney({ amount: 123456, currency: "EUR" }, "pt"); // "1234,56 €"
 */
export function writeMoney(money: Money, locale: WorkLocale): string {
  return formatMoney(money, TAGS[locale]);
}

/**
 * A day (`yyyy-mm-dd`) written the locale's way, as the calendar day it is.
 *
 * @example
 * writeDay("2027-01-04", "en"); // "4 January 2027"
 */
export function writeDay(day: string, locale: WorkLocale): string {
  return new Intl.DateTimeFormat(TAGS[locale], {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

/**
 * A quantity with its unit, written the locale's way.
 *
 * @example
 * writeQuantity("2.5", "meter", "pt"); // "2,5 m"
 */
export function writeQuantity(
  quantity: number | string,
  unit: keyof typeof WORK_WORDS.unit,
  locale: WorkLocale,
): string {
  return `${new Intl.NumberFormat(TAGS[locale], { maximumFractionDigits: 3 }).format(Number(quantity))} ${say(WORK_WORDS.unit[unit], locale)}`;
}

/**
 * A rate in basis points as a percentage, written the locale's way.
 *
 * @example
 * writeRate(2300, "en"); // "23%"
 */
export function writeRate(basisPoints: number, locale: WorkLocale): string {
  return new Intl.NumberFormat(TAGS[locale], { style: "percent", maximumFractionDigits: 2 }).format(
    basisPoints / 10_000,
  );
}

/** The tone each state's badge has. */
export const STATE_TONES = {
  task: {
    ready: "info",
    started: "progress",
    blocked: "warning",
    scheduled: "planned",
    "on-hold": "warning",
    finished: "success",
    canceled: "neutral",
  },
  item: {
    waiting: "neutral",
    "in-progress": "progress",
    blocked: "warning",
    done: "success",
    "pending-change": "warning",
    canceled: "neutral",
  },
  job: {
    draft: "neutral",
    quoted: "warning",
    accepted: "info",
    booked: "planned",
    "in-progress": "progress",
    delivered: "success",
    closed: "neutral",
    canceled: "danger",
  },
  quotation: {
    draft: "neutral",
    sent: "warning",
    accepted: "success",
    declined: "danger",
    expired: "warning",
    withdrawn: "neutral",
  },
  approval: { draft: "neutral", sent: "warning", approved: "success", rejected: "danger", withdrawn: "neutral" },
} as const satisfies {
  task: Record<TaskState, Tone>;
  item: Record<ItemState, Tone>;
  job: Record<JobState, Tone>;
  quotation: Record<QuotationState, Tone>;
  approval: Record<ApprovalState, Tone>;
};
