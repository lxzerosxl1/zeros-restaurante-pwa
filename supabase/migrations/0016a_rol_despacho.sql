-- =====================================================================
-- Rol nuevo "despacho" (runner de la pasada). EJECUTAR SOLO ESTO PRIMERO,
-- y luego 0016b en otra ejecución (Postgres no permite usar el valor nuevo
-- en la misma transacción en que se crea).
-- =====================================================================
alter type rol_usuario add value if not exists 'despacho';
