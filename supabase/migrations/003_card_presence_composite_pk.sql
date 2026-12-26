alter table public.card_presence drop constraint card_presence_pkey;

alter table public.card_presence
  add primary key (card_id, user_id, editor_session);
