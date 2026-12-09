-- Presence is per editor session, not per card. The presence repository
-- upserts on (card_id, user_id, editor_session); the original primary key
-- on card_id alone made every upsert fail with "there is no unique or
-- exclusion constraint matching the ON CONFLICT specification", and a
-- second editor on the same card could never coexist with the first.
alter table public.card_presence drop constraint card_presence_pkey;

alter table public.card_presence
  add primary key (card_id, user_id, editor_session);
