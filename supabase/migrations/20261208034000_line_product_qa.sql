begin;

create table public.line_accounts (
    id uuid primary key default gen_random_uuid(),
    line_user_id text not null unique
        check (line_user_id ~ '^U[0-9a-f]{32}$'),
    user_id uuid references auth.users (id) on delete set null,
    first_seen_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    created_at timestamptz not null default now()
);

create unique index line_accounts_user_id_uidx
    on public.line_accounts (user_id)
    where user_id is not null;

create table public.line_product_question_events (
    webhook_event_id text primary key
        check (char_length(webhook_event_id) between 1 and 64),
    destination text not null
        check (destination ~ '^U[0-9a-f]{32}$'),
    line_account_id uuid not null
        references public.line_accounts (id) on delete cascade,
    line_message_id text not null
        check (char_length(line_message_id) between 1 and 100),
    message_text text not null
        check (
            message_text = btrim(message_text)
            and char_length(message_text) between 1 and 1000
        ),
    event_occurred_at timestamptz not null,
    is_redelivery boolean not null default false,
    status text not null default 'received'
        check (status in ('received', 'processing', 'completed', 'failed')),
    attempts integer not null default 0 check (attempts >= 0),
    answer_text text check (
        answer_text is null or char_length(answer_text) between 1 and 5000
    ),
    llm_response_id text check (
        llm_response_id is null or char_length(llm_response_id) between 1 and 200
    ),
    model text check (model is null or char_length(model) between 1 and 100),
    tool_calls integer check (tool_calls is null or tool_calls >= 0),
    error_code text check (
        error_code is null or error_code ~ '^[A-Z0-9_]{1,64}$'
    ),
    received_at timestamptz not null default now(),
    processed_at timestamptz,
    expires_at timestamptz not null default (now() + interval '30 days')
);

create index line_product_question_events_account_received_idx
    on public.line_product_question_events (line_account_id, received_at desc);
create index line_product_question_events_status_received_idx
    on public.line_product_question_events (status, received_at)
    where status in ('received', 'processing', 'failed');
create index line_product_question_events_expires_idx
    on public.line_product_question_events (expires_at);

alter table public.line_accounts enable row level security;
alter table public.line_product_question_events enable row level security;

revoke all on public.line_accounts, public.line_product_question_events
    from public, anon, authenticated;
grant all on public.line_accounts, public.line_product_question_events
    to service_role;

create or replace function public.claim_line_product_question(
    p_webhook_event_id text,
    p_destination text,
    p_line_user_id text,
    p_line_message_id text,
    p_message_text text,
    p_event_occurred_at timestamptz,
    p_is_redelivery boolean
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
    account_id uuid;
    claimed boolean;
begin
    insert into public.line_accounts as account (
        line_user_id,
        first_seen_at,
        last_seen_at
    )
    values (
        p_line_user_id,
        now(),
        now()
    )
    on conflict (line_user_id) do update
    set last_seen_at = greatest(account.last_seen_at, excluded.last_seen_at)
    returning id into account_id;

    insert into public.line_product_question_events (
        webhook_event_id,
        destination,
        line_account_id,
        line_message_id,
        message_text,
        event_occurred_at,
        is_redelivery
    )
    values (
        p_webhook_event_id,
        p_destination,
        account_id,
        p_line_message_id,
        p_message_text,
        p_event_occurred_at,
        p_is_redelivery
    )
    on conflict (webhook_event_id) do nothing;

    update public.line_product_question_events as event
    set status = 'processing',
        attempts = event.attempts + 1,
        is_redelivery = event.is_redelivery or p_is_redelivery,
        error_code = null,
        processed_at = null
    where event.webhook_event_id = p_webhook_event_id
      and event.status in ('received', 'failed')
    returning true into claimed;

    return coalesce(claimed, false);
end
$$;

revoke all on function public.claim_line_product_question(
    text, text, text, text, text, timestamptz, boolean
) from public, anon, authenticated;
grant execute on function public.claim_line_product_question(
    text, text, text, text, text, timestamptz, boolean
) to service_role;

commit;
