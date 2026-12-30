-- Local development seed data (do NOT use dummy channel IDs in production)
-- Core public Bible translations (KJV, WEB) and public chat rooms are seeded
-- idempotently inside migrations/0001_initial_schema.sql.

insert into public.reading_plans (id, title, description, duration_days, is_published)
values (
  '00000000-0000-4000-8000-000000000101',
  'Psalms in 30 Days',
  'Walk through selected Psalms for morning and evening prayer.',
  30,
  true
)
on conflict (id) do nothing;

insert into public.reading_plan_days (plan_id, day_number, title, osis_ranges)
values
  ('00000000-0000-4000-8000-000000000101', 1, 'Blessed Is the One', array['PSA.1.1-6']),
  ('00000000-0000-4000-8000-000000000101', 2, 'The Lord Is My Shepherd', array['PSA.23.1-6'])
on conflict (plan_id, day_number) do nothing;
