\set ON_ERROR_STOP on

begin;

do $$
declare
    first_claim boolean;
    duplicate_claim boolean;
    retry_claim boolean;
    completed_claim boolean;
    saved_attempts integer;
begin
    first_claim := public.claim_line_product_question(
        p_webhook_event_id => '01LINEPRODUCTQATEST00000001',
        p_destination => 'U11111111111111111111111111111111',
        p_line_user_id => 'U22222222222222222222222222222222',
        p_line_message_id => 'line-message-1',
        p_message_text => 'ชาเขียวราคาเท่าไร',
        p_event_occurred_at => '2026-12-08T00:00:00Z',
        p_is_redelivery => false
    );

    duplicate_claim := public.claim_line_product_question(
        p_webhook_event_id => '01LINEPRODUCTQATEST00000001',
        p_destination => 'U11111111111111111111111111111111',
        p_line_user_id => 'U22222222222222222222222222222222',
        p_line_message_id => 'line-message-1',
        p_message_text => 'ชาเขียวราคาเท่าไร',
        p_event_occurred_at => '2026-12-08T00:00:00Z',
        p_is_redelivery => true
    );

    if first_claim is not true or duplicate_claim is not false then
        raise exception 'new event must be claimed once';
    end if;

    update public.line_product_question_events
    set status = 'failed', error_code = 'AI_PROVIDER_ERROR'
    where webhook_event_id = '01LINEPRODUCTQATEST00000001';

    retry_claim := public.claim_line_product_question(
        p_webhook_event_id => '01LINEPRODUCTQATEST00000001',
        p_destination => 'U11111111111111111111111111111111',
        p_line_user_id => 'U22222222222222222222222222222222',
        p_line_message_id => 'line-message-1',
        p_message_text => 'ชาเขียวราคาเท่าไร',
        p_event_occurred_at => '2026-12-08T00:00:00Z',
        p_is_redelivery => true
    );

    if retry_claim is not true then
        raise exception 'failed event must be claimable on redelivery';
    end if;

    select attempts
    into saved_attempts
    from public.line_product_question_events
    where webhook_event_id = '01LINEPRODUCTQATEST00000001';

    if saved_attempts <> 2 then
        raise exception 'expected two processing attempts, got %', saved_attempts;
    end if;

    update public.line_product_question_events
    set status = 'completed', processed_at = now()
    where webhook_event_id = '01LINEPRODUCTQATEST00000001';

    completed_claim := public.claim_line_product_question(
        p_webhook_event_id => '01LINEPRODUCTQATEST00000001',
        p_destination => 'U11111111111111111111111111111111',
        p_line_user_id => 'U22222222222222222222222222222222',
        p_line_message_id => 'line-message-1',
        p_message_text => 'ชาเขียวราคาเท่าไร',
        p_event_occurred_at => '2026-12-08T00:00:00Z',
        p_is_redelivery => true
    );

    if completed_claim is not false then
        raise exception 'completed event must never be reclaimed';
    end if;
end
$$;

rollback;
