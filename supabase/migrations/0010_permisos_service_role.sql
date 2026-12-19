-- =====================================================================
-- Permisos para service_role (lo usa la Edge Function "crear-usuario").
-- Igual que 0003 para authenticated: los proyectos nuevos de Supabase no
-- dan permisos automáticos sobre tablas creadas por SQL.
-- service_role ignora RLS, pero igual necesita GRANT sobre las tablas.
-- =====================================================================
grant usage on schema public to service_role;

grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
