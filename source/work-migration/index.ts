import { auditMigration } from "@sharadox/database-web-library/audit-migration";
import { checkIdentifier } from "@sharadox/database-web-library/identifier";
import { createTypeCheck } from "@sharadox/database-web-library/type-check-create";
import { typeCountMigration } from "@sharadox/database-web-library/type-count-migration";
import { createTypeTable } from "@sharadox/database-web-library/type-table-create";
import type { Migration } from "@sharadox/database-web-library/migration/type";
import type { WorkMigrationOptions, WorkOutsideReference } from "@sharadox/work-web-library/work-migration/type";

/** The table that records which work migrations a database has applied, in the work's schema. */
export const WORK_MIGRATION_TABLE = "work_migration";

/** Every table the work migrations make (besides the migration records). */
export const WORK_TABLES = [
  "tax_rate",
  "task_type",
  "task_type_role",
  "task_type_duration",
  "task_type_visit",
  "task_type_before_acceptance",
  "task_type_labor",
  "task_type_gate_delivery",
  "item_type",
  "item_type_base_price",
  "item_type_unit_piece",
  "item_type_unit_meter",
  "item_type_unit_square_meter",
  "item_type_withdrawal_excluded",
  "item_type_withdrawal_service",
  "item_type_withdrawal_standard",
  "task_template",
  "task_template_dependency",
  "job_task_template",
  "job_task_template_after_items",
  "job_task_template_dependency",
  "job_task_template_optional",
  "terms_version",
  "sequence",
  "staff_member",
  "staff_member_account",
  "staff_member_hourly_cost",
  "job",
  "job_note",
  "job_address",
  "job_priority",
  "job_start",
  "job_deadline",
  "job_finish_estimate_manual",
  "job_canceled",
  "job_delivered",
  "job_closed",
  "item",
  "item_price",
  "item_price_manual",
  "item_canceled",
  "item_label",
  "discount",
  "discount_item",
  "discount_job",
  "discount_percentage",
  "discount_amount",
  "quotation",
  "quotation_tax",
  "quotation_line",
  "quotation_line_discount",
  "quotation_line_unit_piece",
  "quotation_line_unit_meter",
  "quotation_line_unit_square_meter",
  "quotation_discount",
  "quotation_file",
  "quotation_terms",
  "quotation_sent",
  "quotation_viewed",
  "quotation_accepted",
  "quotation_accepted_by",
  "quotation_accepted_account",
  "quotation_accepted_early_start",
  "quotation_declined",
  "quotation_declined_reason",
  "quotation_withdrawn",
  "quotation_expired",
  "task",
  "task_item",
  "task_job",
  "task_after_items",
  "task_note",
  "task_template_origin",
  "task_job_template_origin",
  "task_dependency",
  "task_priority",
  "task_start",
  "task_deadline",
  "task_assignee",
  "task_hold",
  "task_started",
  "task_finished",
  "task_canceled",
  "task_reopened",
  "task_open",
  "approval",
  "approval_description",
  "approval_item",
  "approval_material",
  "approval_sample",
  "approval_design",
  "approval_change_order",
  "approval_blocks_task",
  "approval_sent",
  "approval_approved",
  "approval_approved_by",
  "approval_approved_account",
  "approval_rejected",
  "approval_withdrawn",
  "change_order",
  "change_order_approval",
  "change_order_item_added",
  "change_order_item_removed",
  "change_order_price_changed",
  "item_pending_change",
  "change_order_applied",
  "change_order_applied_total_before",
  "change_order_applied_total_after",
  "time_entry",
  "time_entry_end",
  "time_entry_running",
  "time_entry_manual",
] as const;

/**
 * The columns naming another library's things by id, without a foreign key, so this library depends on no other
 * domain library: an application composing them (the platform's link migrations) adds the keys.
 */
export const WORK_OUTSIDE_REFERENCES: readonly WorkOutsideReference[] = [
  { table: "job", column: "client_party_id", references: "party", onDelete: "restrict" },
  { table: "job_address", column: "address_id", references: "address", onDelete: "restrict" },
  { table: "quotation_file", column: "file_id", references: "file", onDelete: "restrict" },
  { table: "terms_version", column: "file_id", references: "file", onDelete: "restrict" },
];

/** An id column, the same in every table. */
const ID = "id uuid primary key default uuidv7() check (uuid_extract_version(id) = 7)";

/** A text a person typed, trimmed, from 1 to `maximum` characters. */
const typed = (column: string, maximum: number) =>
  `${column} text not null check (${column} = btrim(${column}) and char_length(${column}) between 1 and ${maximum})`;

/** A configuration row's kebab-case identifier, case-insensitively unique in its table. */
const identifier = (table: string) => `
      create table ${table} (
        ${ID},
        identifier text not null constraint ${table}_identifier_check check (identifier ~ '^[a-z0-9]+(-[a-z0-9]+)*$')`;
const identifierKey = (table: string) => `
      create unique index ${table}_identifier_key on ${table} (lower(identifier));
      select audit_columns('${table}');`;

/** An amount in minor units (cents), never negative. */
const amount = (column: string) => `${column} bigint not null check (${column} >= 0)`;

/** A SHA-256 in lowercase hexadecimal. */
const sha256 = (column: string) => `${column} text not null check (${column} ~ '^[0-9a-f]{64}$')`;

/** A presence table (a type, a fact, a mark) holding only the thing it marks. */
const mark = (table: string, thing: string) => createTypeTable(table, thing);

/** A presence table holding its thing and more columns. */
const markWith = (table: string, thing: string, columns: string) => `
      create table ${table} (
        ${ID},
        ${thing}_id uuid not null unique references ${thing} (id) on delete cascade,
        ${columns}
      );
      select audit_columns('${table}');`;

/** A trigger function raising a check violation (`23514`) when `condition` holds for the new row. */
const refuse = (schema: string, name: string, condition: string, message: string, declarations = "") => `
      create function ${name}() returns trigger
      language plpgsql set search_path = ${schema} as $$
      ${declarations}
      begin
        if ${condition} then
          raise exception '${message}' using errcode = '23514';
        end if;
        return new;
      end $$;`;

/** Refuses a dependency that would close a loop: `edges` is the table, `from` and `to` its two columns. */
const acyclic = (schema: string, edges: string, from: string, to: string) => `
      create function ${edges}_cycle_check() returns trigger
      language plpgsql set search_path = ${schema} as $$
      begin
        if new.${from} = new.${to} or exists (
          with recursive reached (id) as (
            select ${to} from ${edges} where ${from} = new.${to}
            union select edge.${to} from ${edges} edge join reached on edge.${from} = reached.id
          ) select 1 from reached where id = new.${from}
        ) then
          raise exception '${edges} would close a loop' using errcode = '23514';
        end if;
        return new;
      end $$;
      create trigger ${edges}_cycle_check before insert or update on ${edges}
        for each row execute function ${edges}_cycle_check();`;

/** The configuration a company declares: tax rates, task types, item types, task templates, terms and numbering. */
function configurationMigration(schema: string, accountTable: string, roleTable: string): string {
  return `
      -- Tax rates by identifier (standard-23 → 2300 basis points).
      ${identifier("tax_rate")},
        basis_points integer not null check (basis_points between 0 and 10000)
      );${identifierKey("tax_rate")}

      -- Task types, the Roles performing each, and what each needs.
      ${identifier("task_type")}
      );${identifierKey("task_type")}
      create table task_type_role (
        ${ID},
        task_type_id uuid not null references task_type (id) on delete cascade,
        role_id uuid not null references ${roleTable} (id) on delete cascade,
        constraint task_type_role_key unique (task_type_id, role_id)
      );
      create index task_type_role_role on task_type_role (role_id);
      select audit_columns('task_type_role');
      ${markWith("task_type_duration", "task_type", "minutes integer not null check (minutes > 0)")}
      ${mark("task_type_visit", "task_type")}
      ${mark("task_type_before_acceptance", "task_type")}
      ${mark("task_type_labor", "task_type")}
      ${mark("task_type_gate_delivery", "task_type")}

      -- Item types: a tax rate, a base price when it has one, exactly one unit and one withdrawal case.
      ${identifier("item_type")},
        tax_rate_id uuid not null references tax_rate (id) on delete restrict
      );${identifierKey("item_type")}
      ${markWith("item_type_base_price", "item_type", amount("amount"))}
      ${mark("item_type_unit_piece", "item_type")}
      ${mark("item_type_unit_meter", "item_type")}
      ${mark("item_type_unit_square_meter", "item_type")}
      ${createTypeCheck("item_type", ["item_type_unit_piece", "item_type_unit_meter", "item_type_unit_square_meter"], "exactly-one", { name: "item_type_unit" })}
      ${mark("item_type_withdrawal_excluded", "item_type")}
      ${mark("item_type_withdrawal_service", "item_type")}
      ${mark("item_type_withdrawal_standard", "item_type")}
      ${createTypeCheck("item_type", ["item_type_withdrawal_excluded", "item_type_withdrawal_service", "item_type_withdrawal_standard"], "exactly-one", { name: "item_type_withdrawal" })}

      -- The tasks an item of a type gets, and their order (same item type, never a loop).
      create table task_template (
        ${ID},
        item_type_id uuid not null references item_type (id) on delete cascade,
        key text not null constraint task_template_key_check check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        task_type_id uuid not null references task_type (id) on delete restrict,
        position integer not null check (position >= 0),
        constraint task_template_item_type_key unique (item_type_id, key),
        constraint task_template_pair_key unique (id, item_type_id)
      );
      create index task_template_task_type on task_template (task_type_id);
      select audit_columns('task_template');
      create table task_template_dependency (
        ${ID},
        item_type_id uuid not null,
        task_template_id uuid not null,
        required_task_template_id uuid not null,
        constraint task_template_dependency_key unique (task_template_id, required_task_template_id),
        constraint task_template_dependency_task_template_fkey foreign key (task_template_id, item_type_id)
          references task_template (id, item_type_id) on delete cascade,
        constraint task_template_dependency_required_fkey foreign key (required_task_template_id, item_type_id)
          references task_template (id, item_type_id) on delete cascade
      );
      create index task_template_dependency_required on task_template_dependency (required_task_template_id);
      select audit_columns('task_template_dependency');
      ${acyclic(schema, "task_template_dependency", "task_template_id", "required_task_template_id")}

      -- Job-level tasks (collection, delivery, installation, a measuring visit).
      create table job_task_template (
        ${ID},
        key text not null constraint job_task_template_key_check check (key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
        task_type_id uuid not null references task_type (id) on delete restrict,
        position integer not null check (position >= 0),
        constraint job_task_template_key_key unique (key)
      );
      select audit_columns('job_task_template');
      ${mark("job_task_template_after_items", "job_task_template")}
      ${mark("job_task_template_optional", "job_task_template")}
      create table job_task_template_dependency (
        ${ID},
        job_task_template_id uuid not null references job_task_template (id) on delete cascade,
        required_job_task_template_id uuid not null references job_task_template (id) on delete cascade,
        constraint job_task_template_dependency_key unique (job_task_template_id, required_job_task_template_id)
      );
      select audit_columns('job_task_template_dependency');
      ${acyclic(schema, "job_task_template_dependency", "job_task_template_id", "required_job_task_template_id")}

      -- The quotation terms as a PDF (file-web-library's file, keyed by the application), per language; immutable.
      ${identifier("terms_version")},
        locale_identifier text not null check (locale_identifier ~ '^[a-z]{2,3}(-[a-z0-9]{2,8})*$'),
        ${sha256("sha_256")},
        file_id uuid not null
      );
      create unique index terms_version_identifier_key on terms_version (lower(identifier), locale_identifier);
      select audit_columns('terms_version');
      ${refuse(schema, "terms_version_change_check", "true", "a terms version never changes")}
      create trigger terms_version_change_check before update on terms_version
        for each row execute function terms_version_change_check();

      -- Display numbers (quotation-2027 → 53): not legal invoice numbers.
      ${identifier("sequence")},
        last_value bigint not null check (last_value >= 0)
      );${identifierKey("sequence")}

      -- Staff members: kept for labor history after the person's Account goes.
      create table staff_member (${ID}, ${typed("name", 200)});
      select audit_columns('staff_member');
      create table staff_member_account (
        ${ID},
        staff_member_id uuid not null unique references staff_member (id) on delete cascade,
        account_id uuid not null unique references ${accountTable} (id) on delete cascade
      );
      select audit_columns('staff_member_account');
      create table staff_member_hourly_cost (
        ${ID},
        staff_member_id uuid not null references staff_member (id) on delete cascade,
        ${amount("amount")},
        effective_from date not null,
        constraint staff_member_hourly_cost_key unique (staff_member_id, effective_from)
      );
      select audit_columns('staff_member_hourly_cost');`;
}

/** Jobs, their items, prices and discounts. */
function jobMigration(schema: string): string {
  return `
      -- A job: a client (party-web-library's party, keyed by the application), a number and a title.
      create table job (
        ${ID},
        client_party_id uuid not null,
        number text not null constraint job_number_check check (number = btrim(number) and char_length(number) between 1 and 40),
        ${typed("title", 200)},
        constraint job_number_key unique (number)
      );
      create index job_client on job (client_party_id);
      select audit_columns('job');
      create table job_note (
        ${ID},
        job_id uuid not null references job (id) on delete cascade,
        ${typed("text", 10000)}
      );
      create index job_note_job on job_note (job_id);
      select audit_columns('job_note');
      ${markWith("job_address", "job", "address_id uuid not null")}
      create index job_address_address on job_address (address_id);
      ${markWith("job_priority", "job", "value integer not null")}
      ${markWith("job_start", "job", "starts_on date not null")}
      ${markWith("job_deadline", "job", "due_on date not null")}
      ${markWith("job_finish_estimate_manual", "job", "finish_on date not null")}
      ${markWith("job_canceled", "job", typed("reason_text", 2000))}
      ${mark("job_delivered", "job")}
      ${mark("job_closed", "job")}

      -- Items: a type, a description and a quantity in the type's unit.
      create table item (
        ${ID},
        job_id uuid not null references job (id) on delete cascade,
        item_type_id uuid not null references item_type (id) on delete restrict,
        position integer not null check (position >= 0),
        ${typed("description", 2000)},
        quantity numeric(12, 3) not null check (quantity > 0),
        constraint item_pair_key unique (id, job_id)
      );
      create index item_job on item (job_id, position);
      create index item_item_type on item (item_type_id);
      select audit_columns('item');
      create table item_price (
        ${ID},
        item_id uuid not null unique references item (id) on delete cascade,
        ${amount("unit_amount")},
        tax_rate_id uuid not null references tax_rate (id) on delete restrict
      );
      select audit_columns('item_price');
      ${mark("item_price_manual", "item")}
      ${mark("item_canceled", "item")}
      ${markWith("item_label", "item", "code text not null unique check (code ~ '^[0-9A-HJKMNP-TV-Z]{8}$')")}

      -- Discounts: on an item or on the whole job, a percentage or an amount.
      create table discount (${ID}, ${typed("description", 200)});
      select audit_columns('discount');
      ${markWith("discount_item", "discount", "item_id uuid not null references item (id) on delete cascade")}
      create index discount_item_item on discount_item (item_id);
      ${markWith("discount_job", "discount", "job_id uuid not null references job (id) on delete cascade")}
      create index discount_job_job on discount_job (job_id);
      ${createTypeCheck("discount", ["discount_item", "discount_job"], "exactly-one", { name: "discount_target" })}
      ${markWith("discount_percentage", "discount", "basis_points integer not null check (basis_points between 1 and 10000)")}
      ${markWith("discount_amount", "discount", "amount bigint not null check (amount > 0)")}
      ${createTypeCheck("discount", ["discount_percentage", "discount_amount"], "exactly-one", { name: "discount_kind" })}

      -- The job an item or a task belongs to.
      create function item_job_id(target uuid) returns uuid
      language sql stable set search_path = ${schema} as $$ select job_id from item where id = target $$;`;
}

/** Quotations: frozen snapshots of a job, sent, viewed, accepted, declined, expired or withdrawn. */
function quotationMigration(schema: string, accountTable: string): string {
  return `
      create table quotation (
        ${ID},
        job_id uuid not null references job (id) on delete cascade,
        version integer not null check (version > 0),
        number text not null constraint quotation_number_check check (number = btrim(number) and char_length(number) between 1 and 40),
        valid_until date not null,
        ${amount("net_amount")},
        ${amount("tax_amount")},
        ${amount("total_amount")},
        constraint quotation_version_key unique (job_id, version),
        constraint quotation_number_key unique (number),
        constraint quotation_total_check check (net_amount + tax_amount = total_amount)
      );
      select audit_columns('quotation');
      create table quotation_tax (
        ${ID},
        quotation_id uuid not null references quotation (id) on delete cascade,
        basis_points integer not null check (basis_points between 0 and 10000),
        ${amount("net_amount")},
        ${amount("tax_amount")},
        constraint quotation_tax_key unique (quotation_id, basis_points)
      );
      select audit_columns('quotation_tax');
      create table quotation_line (
        ${ID},
        quotation_id uuid not null references quotation (id) on delete cascade,
        position integer not null check (position >= 0),
        item_id uuid not null references item (id) on delete restrict,
        ${typed("description", 2000)},
        quantity numeric(12, 3) not null check (quantity > 0),
        ${amount("unit_amount")},
        ${amount("gross_amount")},
        ${amount("discount_amount")},
        ${amount("job_discount_amount")},
        ${amount("net_amount")},
        tax_rate_basis_points integer not null check (tax_rate_basis_points between 0 and 10000),
        ${amount("tax_amount")},
        constraint quotation_line_position_key unique (quotation_id, position),
        constraint quotation_line_item_key unique (quotation_id, item_id)
      );
      create index quotation_line_item on quotation_line (item_id);
      select audit_columns('quotation_line');
      create table quotation_line_discount (
        ${ID},
        quotation_line_id uuid not null references quotation_line (id) on delete cascade,
        position integer not null check (position >= 0),
        ${typed("description", 200)},
        ${amount("amount")},
        constraint quotation_line_discount_key unique (quotation_line_id, position)
      );
      select audit_columns('quotation_line_discount');
      create table quotation_discount (
        ${ID},
        quotation_id uuid not null references quotation (id) on delete cascade,
        position integer not null check (position >= 0),
        ${typed("description", 200)},
        ${amount("amount")},
        constraint quotation_discount_key unique (quotation_id, position)
      );
      select audit_columns('quotation_discount');
      ${markWith("quotation_file", "quotation", `file_id uuid not null, ${sha256("sha_256")}`)}
      ${markWith("quotation_terms", "quotation", "terms_version_id uuid not null references terms_version (id) on delete restrict")}
      ${mark("quotation_sent", "quotation")}
      create table quotation_viewed (
        ${ID},
        quotation_id uuid not null references quotation (id) on delete cascade,
        ${sha256("ip_hash")}
      );
      create index quotation_viewed_quotation on quotation_viewed (quotation_id);
      select audit_columns('quotation_viewed');
      ${markWith(
        "quotation_accepted",
        "quotation",
        `${typed("typed_name", 200)},
        ${typed("ip_address", 64)},
        ${typed("user_agent", 1000)},
        ${sha256("terms_sha_256")},
        ${sha256("pdf_sha_256")}`,
      )}
      ${markWith(
        "quotation_accepted_by",
        "quotation_accepted",
        `${typed("name", 200)},
        ${typed("identifier", 200)},
        ${typed("email", 320)}`,
      )}
      ${markWith("quotation_accepted_account", "quotation_accepted", `account_id uuid not null references ${accountTable} (id) on delete cascade`)}
      ${mark("quotation_accepted_early_start", "quotation_accepted")}
      ${mark("quotation_declined", "quotation")}
      ${markWith("quotation_declined_reason", "quotation_declined", typed("reason_text", 2000))}
      ${mark("quotation_withdrawn", "quotation")}
      ${mark("quotation_expired", "quotation")}

      -- The facts make a state: accepting, declining and expiring need a sent quotation, at most one of the three,
      -- and none once withdrawn.
      -- Only one sent quotation of a job is open at a time. Checked at commit.
      create function quotation_state_check() returns trigger
      language plpgsql set search_path = ${schema} as $$
      declare
        target uuid;
        sent boolean;
        ended integer;
        withdrawn boolean;
      begin
        if tg_op = 'DELETE' then target := old.quotation_id; else target := new.quotation_id; end if;
        if not exists (select 1 from quotation where id = target) then return null; end if;
        sent := exists (select 1 from quotation_sent where quotation_id = target);
        withdrawn := exists (select 1 from quotation_withdrawn where quotation_id = target);
        ended := (select count(*) from quotation_accepted where quotation_id = target)
          + (select count(*) from quotation_declined where quotation_id = target)
          + (select count(*) from quotation_expired where quotation_id = target);
        if ended > 0 and not sent then
          raise exception 'a quotation is accepted, declined or expired only once sent' using errcode = '23514';
        end if;
        if ended > 1 then
          raise exception 'a quotation is accepted, declined or expired, only one of them' using errcode = '23514';
        end if;
        if withdrawn and ended > 0 then
          raise exception 'a withdrawn quotation is never accepted, declined or expired' using errcode = '23514';
        end if;
        if sent and not withdrawn and ended = 0 and exists (
          select 1 from quotation other join quotation_sent on quotation_sent.quotation_id = other.id
          where other.job_id = (select job_id from quotation where id = target) and other.id <> target
            and not exists (select 1 from quotation_withdrawn where quotation_id = other.id)
            and not exists (select 1 from quotation_accepted where quotation_id = other.id)
            and not exists (select 1 from quotation_declined where quotation_id = other.id)
            and not exists (select 1 from quotation_expired where quotation_id = other.id)
        ) then
          raise exception 'a job has one open quotation at a time' using errcode = '23514';
        end if;
        return null;
      end $$;
      ${["quotation_sent", "quotation_accepted", "quotation_declined", "quotation_withdrawn", "quotation_expired"]
        .map(
          (table) => `
      create constraint trigger quotation_state_check after insert or update or delete on ${table}
        deferrable initially deferred for each row execute function quotation_state_check();`,
        )
        .join("")}

      -- A frozen line is an item of the quotation's own job.
      ${refuse(
        schema,
        "quotation_line_job_check",
        "item_job_id(new.item_id) is distinct from (select job_id from quotation where id = new.quotation_id)",
        "a quotation line is an item of its own job",
      )}
      create trigger quotation_line_job_check before insert or update on quotation_line
        for each row execute function quotation_line_job_check();`;
}

/** Tasks: what belongs to an item or to the job, their order, dates, people and facts. */
function taskMigration(schema: string, accountTable: string): string {
  return `
      create table task (
        ${ID},
        task_type_id uuid not null references task_type (id) on delete restrict,
        position integer not null check (position >= 0)
      );
      create index task_task_type on task (task_type_id);
      select audit_columns('task');
      ${markWith("task_item", "task", "item_id uuid not null references item (id) on delete cascade")}
      create index task_item_item on task_item (item_id);
      ${markWith("task_job", "task", "job_id uuid not null references job (id) on delete cascade")}
      create index task_job_job on task_job (job_id);
      ${createTypeCheck("task", ["task_item", "task_job"], "exactly-one", { name: "task_target" })}
      ${mark("task_after_items", "task")}
      create table task_note (
        ${ID},
        task_id uuid not null references task (id) on delete cascade,
        ${typed("text", 10000)}
      );
      create index task_note_task on task_note (task_id);
      select audit_columns('task_note');
      ${markWith("task_template_origin", "task", "task_template_id uuid not null references task_template (id) on delete restrict")}
      ${markWith("task_job_template_origin", "task", "job_task_template_id uuid not null references job_task_template (id) on delete restrict")}

      -- The job a task belongs to: its item's, or its own.
      create function task_job_id(target uuid) returns uuid
      language sql stable set search_path = ${schema} as $$
        select coalesce(
          (select item.job_id from task_item join item on item.id = task_item.item_id where task_item.task_id = target),
          (select job_id from task_job where task_id = target))
      $$;

      create table task_dependency (
        ${ID},
        task_id uuid not null references task (id) on delete cascade,
        required_task_id uuid not null references task (id) on delete cascade,
        constraint task_dependency_key unique (task_id, required_task_id)
      );
      create index task_dependency_required on task_dependency (required_task_id);
      select audit_columns('task_dependency');
      ${acyclic(schema, "task_dependency", "task_id", "required_task_id")}
      ${refuse(
        schema,
        "task_dependency_job_check",
        "task_job_id(new.task_id) is distinct from task_job_id(new.required_task_id)",
        "a task depends only on tasks of its own job",
      )}
      create trigger task_dependency_job_check before insert or update on task_dependency
        for each row execute function task_dependency_job_check();

      ${markWith("task_priority", "task", "value integer not null")}
      ${markWith("task_start", "task", "starts_on date not null")}
      ${markWith("task_deadline", "task", "due_on date not null")}
      create table task_assignee (
        ${ID},
        task_id uuid not null references task (id) on delete cascade,
        account_id uuid not null references ${accountTable} (id) on delete cascade,
        constraint task_assignee_key unique (task_id, account_id)
      );
      create index task_assignee_account on task_assignee (account_id);
      select audit_columns('task_assignee');
      ${markWith("task_hold", "task", typed("reason_text", 2000))}
      ${mark("task_started", "task")}
      ${mark("task_finished", "task")}
      ${mark("task_canceled", "task")}
      create table task_reopened (
        ${ID},
        task_id uuid not null references task (id) on delete cascade,
        ${typed("reason_text", 2000)}
      );
      create index task_reopened_task on task_reopened (task_id);
      select audit_columns('task_reopened');
      ${mark("task_open", "task")}

      -- A finished task was started, and is never canceled too; a canceled or finished one isn't on hold.
      ${refuse(
        schema,
        "task_finished_check",
        "not exists (select 1 from task_started where task_id = new.task_id) or exists (select 1 from task_canceled where task_id = new.task_id)",
        "a task is finished only once started, and never once canceled",
      )}
      create trigger task_finished_check before insert on task_finished
        for each row execute function task_finished_check();
      ${refuse(
        schema,
        "task_canceled_check",
        "exists (select 1 from task_finished where task_id = new.task_id)",
        "a finished task is never canceled",
      )}
      create trigger task_canceled_check before insert on task_canceled
        for each row execute function task_canceled_check();
      ${refuse(
        schema,
        "task_hold_check",
        "exists (select 1 from task_finished where task_id = new.task_id) or exists (select 1 from task_canceled where task_id = new.task_id)",
        "a finished or canceled task isn''t put on hold",
      )}
      create trigger task_hold_check before insert on task_hold
        for each row execute function task_hold_check();

      -- task_open: every task neither finished nor canceled, where the feed starts.
      create function task_open_keep() returns trigger
      language plpgsql set search_path = ${schema} as $$
      declare target uuid;
      begin
        if tg_op = 'DELETE' then target := old.task_id; elsif tg_table_name = 'task' then target := new.id;
        else target := new.task_id; end if;
        if not exists (select 1 from task where id = target) then return null; end if;
        if exists (select 1 from task_finished where task_id = target)
          or exists (select 1 from task_canceled where task_id = target) then
          delete from task_open where task_id = target;
        else
          insert into task_open (task_id) values (target) on conflict (task_id) do nothing;
        end if;
        return null;
      end $$;
      create trigger task_open_keep after insert on task for each row execute function task_open_keep();
      create trigger task_open_keep after insert or delete on task_finished
        for each row execute function task_open_keep();
      create trigger task_open_keep after insert or delete on task_canceled
        for each row execute function task_open_keep();`;
}

/** Approvals the client gives, and change orders after acceptance. */
function approvalMigration(schema: string, accountTable: string): string {
  return `
      create table approval (
        ${ID},
        job_id uuid not null references job (id) on delete cascade,
        ${typed("title", 200)}
      );
      create index approval_job on approval (job_id);
      select audit_columns('approval');
      ${markWith("approval_description", "approval", typed("text", 10000))}
      create table approval_item (
        ${ID},
        approval_id uuid not null references approval (id) on delete cascade,
        item_id uuid not null references item (id) on delete cascade,
        constraint approval_item_key unique (approval_id, item_id)
      );
      create index approval_item_item on approval_item (item_id);
      select audit_columns('approval_item');
      ${mark("approval_material", "approval")}
      ${mark("approval_sample", "approval")}
      ${mark("approval_design", "approval")}
      ${mark("approval_change_order", "approval")}
      ${createTypeCheck("approval", ["approval_material", "approval_sample", "approval_design", "approval_change_order"], "exactly-one", { name: "approval_kind" })}
      create table approval_blocks_task (
        ${ID},
        approval_id uuid not null references approval (id) on delete cascade,
        task_id uuid not null references task (id) on delete cascade,
        constraint approval_blocks_task_key unique (approval_id, task_id)
      );
      create index approval_blocks_task_task on approval_blocks_task (task_id);
      select audit_columns('approval_blocks_task');
      ${refuse(
        schema,
        "approval_item_job_check",
        "item_job_id(new.item_id) is distinct from (select job_id from approval where id = new.approval_id)",
        "an approval concerns items of its own job",
      )}
      create trigger approval_item_job_check before insert or update on approval_item
        for each row execute function approval_item_job_check();
      ${refuse(
        schema,
        "approval_blocks_task_job_check",
        "task_job_id(new.task_id) is distinct from (select job_id from approval where id = new.approval_id)",
        "an approval blocks tasks of its own job",
      )}
      create trigger approval_blocks_task_job_check before insert or update on approval_blocks_task
        for each row execute function approval_blocks_task_job_check();
      ${mark("approval_sent", "approval")}
      ${markWith("approval_approved", "approval", `${typed("ip_address", 64)}, ${typed("user_agent", 1000)}`)}
      ${markWith(
        "approval_approved_by",
        "approval_approved",
        `${typed("name", 200)},
        ${typed("identifier", 200)},
        ${typed("email", 320)}`,
      )}
      ${markWith("approval_approved_account", "approval_approved", `account_id uuid not null references ${accountTable} (id) on delete cascade`)}
      ${markWith("approval_rejected", "approval", typed("comment_text", 2000))}
      ${mark("approval_withdrawn", "approval")}

      -- Approving and rejecting need a sent approval, one of them, and none once withdrawn. Checked at commit.
      create function approval_state_check() returns trigger
      language plpgsql set search_path = ${schema} as $$
      declare
        target uuid;
        ended integer;
      begin
        if tg_op = 'DELETE' then target := old.approval_id; else target := new.approval_id; end if;
        if not exists (select 1 from approval where id = target) then return null; end if;
        ended := (select count(*) from approval_approved where approval_id = target)
          + (select count(*) from approval_rejected where approval_id = target)
          + (select count(*) from approval_withdrawn where approval_id = target);
        if ended > 1 then
          raise exception 'an approval is approved, rejected or withdrawn, only one of them' using errcode = '23514';
        end if;
        if not exists (select 1 from approval_sent where approval_id = target) and (
          exists (select 1 from approval_approved where approval_id = target)
          or exists (select 1 from approval_rejected where approval_id = target)) then
          raise exception 'an approval is approved or rejected only once sent' using errcode = '23514';
        end if;
        return null;
      end $$;
      ${["approval_sent", "approval_approved", "approval_rejected", "approval_withdrawn"]
        .map(
          (table) => `
      create constraint trigger approval_state_check after insert or update or delete on ${table}
        deferrable initially deferred for each row execute function approval_state_check();`,
        )
        .join("")}

      create table change_order (
        ${ID},
        job_id uuid not null references job (id) on delete cascade,
        number integer not null check (number > 0),
        constraint change_order_number_key unique (job_id, number)
      );
      select audit_columns('change_order');
      create table change_order_approval (
        ${ID},
        change_order_id uuid not null unique references change_order (id) on delete cascade,
        approval_id uuid not null unique references approval (id) on delete cascade
      );
      select audit_columns('change_order_approval');
      create table change_order_item_added (
        ${ID},
        change_order_id uuid not null references change_order (id) on delete cascade,
        item_id uuid not null unique references item (id) on delete cascade
      );
      create index change_order_item_added_change_order on change_order_item_added (change_order_id);
      select audit_columns('change_order_item_added');
      create table change_order_item_removed (
        ${ID},
        change_order_id uuid not null references change_order (id) on delete cascade,
        item_id uuid not null references item (id) on delete cascade,
        constraint change_order_item_removed_key unique (change_order_id, item_id)
      );
      select audit_columns('change_order_item_removed');
      create table change_order_price_changed (
        ${ID},
        change_order_id uuid not null references change_order (id) on delete cascade,
        item_id uuid not null references item (id) on delete cascade,
        ${amount("unit_amount_before")},
        ${amount("unit_amount_after")},
        constraint change_order_price_changed_key unique (change_order_id, item_id)
      );
      select audit_columns('change_order_price_changed');
      create table item_pending_change (
        ${ID},
        item_id uuid not null unique references item (id) on delete cascade,
        change_order_id uuid not null references change_order (id) on delete cascade
      );
      select audit_columns('item_pending_change');
      ${mark("change_order_applied", "change_order")}
      ${["change_order_item_added", "change_order_item_removed", "change_order_price_changed", "item_pending_change"]
        .map(
          (table) => `${refuse(
            schema,
            `${table}_job_check`,
            "item_job_id(new.item_id) is distinct from (select job_id from change_order where id = new.change_order_id)",
            "a change order changes items of its own job",
          )}
      create trigger ${table}_job_check before insert or update on ${table}
        for each row execute function ${table}_job_check();`,
        )
        .join("")}
      ${refuse(
        schema,
        "change_order_applied_check",
        "exists (select 1 from change_order_applied where change_order_id = new.change_order_id)",
        "an applied change order never changes",
      )}
      ${["change_order_item_added", "change_order_item_removed", "change_order_price_changed"]
        .map(
          (table) => `
      create trigger ${table}_applied_check before insert or update on ${table}
        for each row execute function change_order_applied_check();`,
        )
        .join("")}`;
}

/** Time entries: who worked on a task, when and for how long. */
function timeMigration(schema: string): string {
  return `
      -- Started at created_at (or the manual start), ended at time_entry_end; one running per staff member.
      create table time_entry (
        ${ID},
        task_id uuid not null references task (id) on delete cascade,
        staff_member_id uuid not null references staff_member (id) on delete restrict
      );
      create index time_entry_task on time_entry (task_id);
      create index time_entry_staff_member on time_entry (staff_member_id);
      select audit_columns('time_entry');
      ${markWith("time_entry_end", "time_entry", "ended_at timestamptz not null")}
      create table time_entry_running (
        ${ID},
        time_entry_id uuid not null unique,
        staff_member_id uuid not null unique,
        constraint time_entry_running_entry_fkey foreign key (time_entry_id) references time_entry (id) on delete cascade,
        constraint time_entry_running_staff_member_fkey foreign key (staff_member_id) references staff_member (id) on delete cascade
      );
      select audit_columns('time_entry_running');
      ${markWith("time_entry_manual", "time_entry", "started_at timestamptz not null, minutes integer not null check (minutes between 1 and 1440)")}

      -- A running entry is its staff member's and has no end; ending it stops it.
      ${refuse(
        schema,
        "time_entry_running_check",
        "(select staff_member_id from time_entry where id = new.time_entry_id) is distinct from new.staff_member_id or exists (select 1 from time_entry_end where time_entry_id = new.time_entry_id) or exists (select 1 from time_entry_manual where time_entry_id = new.time_entry_id)",
        "a running time entry is its staff member''s, not ended and not typed in",
      )}
      create trigger time_entry_running_check before insert or update on time_entry_running
        for each row execute function time_entry_running_check();
      ${refuse(
        schema,
        "time_entry_end_check",
        "new.ended_at <= (select created_at from time_entry where id = new.time_entry_id)",
        "a time entry ends after it starts",
      )}
      create trigger time_entry_end_check before insert or update on time_entry_end
        for each row execute function time_entry_end_check();
      create function time_entry_stop() returns trigger
      language plpgsql set search_path = ${schema} as $$
      begin
        delete from time_entry_running where time_entry_id = new.time_entry_id;
        return null;
      end $$;
      create trigger time_entry_stop after insert on time_entry_end for each row execute function time_entry_stop();`;
}

/**
 * 0002: finishing or canceling a task ends every time entry running on it, at the fact's time (its `created_at`), or
 * just after the entry's start when that is later (another clock), which deletes its `time_entry_running`.
 */
function timeStopMigration(schema: string): string {
  return `
      create function task_time_entry_stop() returns trigger
      language plpgsql set search_path = ${schema} as $$
      begin
        insert into time_entry_end (time_entry_id, ended_at)
          select entry.id, greatest(new.created_at, entry.created_at + interval '1 millisecond')
          from time_entry_running running join time_entry entry on entry.id = running.time_entry_id
          where entry.task_id = new.task_id;
        return null;
      end $$;
      create trigger task_time_entry_stop after insert on task_finished
        for each row execute function task_time_entry_stop();
      create trigger task_time_entry_stop after insert on task_canceled
        for each row execute function task_time_entry_stop();
`;
}

/** The units of quantity: an item type's table and a frozen quotation line's table of each. */
const UNITS = ["piece", "meter", "square_meter"] as const;

/**
 * 0003: a quotation line keeps the unit of quantity its item type had when it was frozen (exactly one of
 * `quotation_line_unit_piece`, `_meter`, `_square_meter`, checked at commit), so a sent quotation never changes when an
 * item type's unit does. A trigger writes it as the line is made; the lines frozen before get their item type's unit
 * now.
 */
function quotationLineUnitMigration(schema: string): string {
  const copy = (unit: (typeof UNITS)[number], lines: string) => `
        insert into quotation_line_unit_${unit} (quotation_line_id)
          select line.id from ${lines} line join item on item.id = line.item_id
          join item_type_unit_${unit} unit on unit.item_type_id = item.item_type_id;`;
  return `
      ${UNITS.map((unit) => mark(`quotation_line_unit_${unit}`, "quotation_line")).join("")}
      ${UNITS.map((unit) => copy(unit, "quotation_line")).join("")}
      ${createTypeCheck(
        "quotation_line",
        UNITS.map((unit) => `quotation_line_unit_${unit}`),
        "exactly-one",
        { name: "quotation_line_unit" },
      )}
      create function quotation_line_unit_freeze() returns trigger
      language plpgsql set search_path = ${schema} as $$
      begin${UNITS.map((unit) => copy(unit, "new_line")).join("")}
        return null;
      end $$;
      create trigger quotation_line_unit_freeze after insert on quotation_line
        referencing new table as new_line for each statement execute function quotation_line_unit_freeze();
`;
}

/**
 * 0004: an applied change order keeps the job's total (discounts and tax included) from just before and just after it
 * (`change_order_applied_total_before`, `_after`; each absent when an active item had no price then).
 */
function changeOrderTotalMigration(): string {
  return ["before", "after"]
    .map((moment) => markWith(`change_order_applied_total_${moment}`, "change_order_applied", amount("amount")))
    .join("");
}

/**
 * work-web-library's migrations, forward only, for `migrate` (or `migrateWork`, which runs them in the right schema):
 * the work's tables in `schema` (`platform` unless told), acceptances, approvals, assignees and staff links
 * referencing `accountTable` (`account.account`), task types' performers `roleTable` (`account.role`), and the audit
 * columns `actorTable` (`account.application_account`), with the actor setting `<schema>.actor`. The same options must
 * be given every time, or the migrations read as changed.
 *
 * @example
 * await migrate(database, createWorkMigrations(), { table: WORK_MIGRATION_TABLE });
 */
export function createWorkMigrations({
  schema = "platform",
  accountTable = "account.account",
  roleTable = "account.role",
  actorTable = "account.application_account",
}: WorkMigrationOptions = {}): Migration[] {
  checkIdentifier(schema, "schema");
  checkIdentifier(accountTable, "table", { qualified: true });
  checkIdentifier(roleTable, "table", { qualified: true });
  const sql = `
      create schema if not exists ${schema};
      ${auditMigration({ schema, actorTable })}
      ${typeCountMigration(schema)}
      ${configurationMigration(schema, accountTable, roleTable)}
      ${jobMigration(schema)}
      ${quotationMigration(schema, accountTable)}
      ${taskMigration(schema, accountTable)}
      ${approvalMigration(schema, accountTable)}
      ${timeMigration(schema)}
`;
  return [
    { name: "0001-work", sql },
    { name: "0002-time-stop", sql: timeStopMigration(schema) },
    { name: "0003-quotation-line-unit", sql: quotationLineUnitMigration(schema) },
    { name: "0004-change-order-total", sql: changeOrderTotalMigration() },
  ];
}
