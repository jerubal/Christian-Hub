-- ============================================================================
-- Christian Society Hub — RLS & Anonymous Identity Smoke Test Suite (pgTAP)
-- Run locally after: npx supabase start && npx supabase db reset
-- ============================================================================

begin;

select plan(24);

-- 1. Every public table must have RLS enabled
select is(
  (
    select count(*)::int
    from pg_tables
    where schemaname = 'public' and rowsecurity = false
  ),
  0,
  'All public tables have Row-Level Security enabled'
);

-- 2. Authenticated role cannot directly SELECT raw chat_messages (protects author_id)
select ok(
  not has_table_privilege('authenticated', 'public.chat_messages', 'SELECT'),
  'authenticated role cannot SELECT directly from chat_messages'
);

-- 3. Anon role cannot directly SELECT raw chat_messages
select ok(
  not has_table_privilege('anon', 'public.chat_messages', 'SELECT'),
  'anon role cannot SELECT directly from chat_messages'
);

-- 4. Authenticated role CAN query masked chat_messages_public view
select ok(
  has_table_privilege('authenticated', 'public.chat_messages_public', 'SELECT'),
  'authenticated role can SELECT from chat_messages_public view'
);

-- 5. OD-05 RPCs are revoked from anon
select ok(
  not has_function_privilege('anon', 'public.reveal_anonymous_author(uuid, text)', 'EXECUTE'),
  'anon role cannot execute reveal_anonymous_author'
);

-- 6. Core public seed rooms exist
select is(
  (select count(*)::int from public.chat_rooms where type = 'public'),
  4,
  'Four Phase 1 public chat rooms are seeded'
);

-- 7. Export and account deletion RPCs are revoked from anon
select ok(
  not has_function_privilege('anon', 'public.export_my_data()', 'EXECUTE'),
  'anon role cannot execute export_my_data'
);

-- 8. Account deletion RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.request_account_deletion()', 'EXECUTE'),
  'anon role cannot execute request_account_deletion'
);

-- 9. Chat posting RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.post_chat_message(uuid, text, boolean)', 'EXECUTE'),
  'anon role cannot execute post_chat_message'
);

-- 10. Private group creation RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.create_private_group(text, text, int)', 'EXECUTE'),
  'anon role cannot execute create_private_group'
);

-- 11. Join-by-invite RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.join_room_by_invite(text)', 'EXECUTE'),
  'anon role cannot execute join_room_by_invite'
);

-- 12. Card-enabled chat RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.post_chat_message_v2(uuid, text, boolean, public.chat_card_type, jsonb)', 'EXECUTE'),
  'anon role cannot execute post_chat_message_v2'
);

-- 13. Order fulfillment webhook RPC is revoked from authenticated clients
select ok(
  not has_function_privilege('authenticated', 'public.fulfill_paid_order(uuid, text, text, text)', 'EXECUTE'),
  'authenticated role cannot execute fulfill_paid_order'
);

-- 14. Order fulfillment webhook RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.fulfill_paid_order(uuid, text, text, text)', 'EXECUTE'),
  'anon role cannot execute fulfill_paid_order'
);

-- 15. Moderation report context RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.get_report_context(uuid)', 'EXECUTE'),
  'anon role cannot execute get_report_context'
);

-- 16. Housekeeping hard-purge RPC is revoked from authenticated clients
select ok(
  not has_function_privilege('authenticated', 'public.purge_expired_deletions()', 'EXECUTE'),
  'authenticated role cannot execute purge_expired_deletions'
);

-- 17. Per-video room RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.get_or_create_video_room(uuid)', 'EXECUTE'),
  'anon role cannot execute get_or_create_video_room'
);

-- 18. Session listing RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.list_my_sessions()', 'EXECUTE'),
  'anon role cannot execute list_my_sessions'
);

-- 19. Sanction lift RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.lift_sanction(uuid, text)', 'EXECUTE'),
  'anon role cannot execute lift_sanction'
);

-- 20. Group member removal RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.remove_room_member(uuid, uuid)', 'EXECUTE'),
  'anon role cannot execute remove_room_member'
);

-- 21. Transactional playlist save RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.save_playlist_tracks_tx(uuid, text, text, uuid[])', 'EXECUTE'),
  'anon role cannot execute save_playlist_tracks_tx'
);

-- 22. Listening history clear RPC is revoked from anon
select ok(
  not has_function_privilege('anon', 'public.delete_listening_history()', 'EXECUTE'),
  'anon role cannot execute delete_listening_history'
);

-- 23. content_editor role value exists in user_role enum
select ok(
  exists(select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'user_role' and e.enumlabel = 'content_editor'),
  'user_role enum includes content_editor'
);

-- 24. audio_tracks search_tsv column exists
select ok(
  exists(select 1 from information_schema.columns where table_schema = 'public' and table_name = 'audio_tracks' and column_name = 'search_tsv'),
  'audio_tracks includes generated search_tsv column'
);

select * from finish();
rollback;
