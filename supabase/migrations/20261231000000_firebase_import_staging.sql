-- Private staging tables for the one-time Firebase migration.
-- Do not add client policies: only the server-side importer should access these rows.

create table if not exists public.firebase_import_documents (
  path text primary key,
  collection_path text not null,
  document_id text not null,
  firebase_uid text,
  data jsonb not null,
  imported_at timestamptz not null default now()
);

create index if not exists firebase_import_documents_collection_idx
  on public.firebase_import_documents (collection_path);
create index if not exists firebase_import_documents_firebase_uid_idx
  on public.firebase_import_documents (firebase_uid)
  where firebase_uid is not null;

create table if not exists public.firebase_import_auth_users (
  firebase_uid text primary key,
  email text,
  email_verified boolean not null default false,
  display_name text,
  photo_url text,
  provider_ids text[] not null default '{}',
  imported_at timestamptz not null default now()
);

create table if not exists public.firebase_user_links (
  firebase_uid text primary key
    references public.firebase_import_auth_users(firebase_uid) on delete cascade,
  supabase_user_id uuid not null unique
    references auth.users(id) on delete cascade,
  linked_at timestamptz not null default now()
);

alter table public.firebase_import_documents enable row level security;
alter table public.firebase_import_auth_users enable row level security;
alter table public.firebase_user_links enable row level security;

revoke all on table
  public.firebase_import_documents,
  public.firebase_import_auth_users,
  public.firebase_user_links
  from anon, authenticated;
grant all on table
  public.firebase_import_documents,
  public.firebase_import_auth_users,
  public.firebase_user_links
  to service_role;
