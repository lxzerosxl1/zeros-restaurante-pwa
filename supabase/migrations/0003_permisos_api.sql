-- =====================================================================
-- Permisos de la API (Data API) para usuarios con sesión.
-- Los proyectos nuevos de Supabase no exponen automáticamente las tablas
-- creadas por SQL → la app recibía 403. La seguridad fila por fila
-- sigue estando en las políticas RLS de 0001_inicial.sql.
-- =====================================================================
grant usage on schema public to authenticated;

grant select, insert, update, delete on all tables    in schema public to authenticated;
grant usage, select                  on all sequences in schema public to authenticated;
grant execute                        on all functions in schema public to authenticated;

-- Tablas y funciones que se creen después heredan estos permisos
alter default privileges in schema public grant select, insert, update, delete on tables    to authenticated;
alter default privileges in schema public grant usage, select                  on sequences to authenticated;
alter default privileges in schema public grant execute                        on functions to authenticated;
