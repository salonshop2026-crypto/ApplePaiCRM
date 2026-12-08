-- Step 3, phase 6: expose the secured salon_v2 schema to PostgREST.
-- public remains first/default and graphql_public remains available.
-- Every salon_v2 table already has FORCE RLS and explicit grants/policies.

begin;
alter role authenticator set pgrst.db_schemas = 'public, graphql_public, salon_v2';
commit;

notify pgrst, 'reload config';
notify pgrst, 'reload schema';

-- Rollback (only if required):
-- alter role authenticator reset pgrst.db_schemas;
-- notify pgrst, 'reload config';
