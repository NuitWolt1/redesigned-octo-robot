alter table public.collection_floors drop constraint if exists collection_floors_source_check;
alter table public.collection_floors add constraint collection_floors_source_check check (source in ('getgems', 'market', 'fragment', 'tonnel'));
