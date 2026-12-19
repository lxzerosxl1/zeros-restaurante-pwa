-- =====================================================================
-- Datos de entrega para pedidos Delivery (la dirección ya existía: direccion_entrega)
-- =====================================================================
alter table pedidos
  add column if not exists telefono_contacto  text,
  add column if not exists referencia_entrega text;
