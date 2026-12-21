-- =====================================================================
-- Permisos del rol "despacho": ve mesas y pedidos, marca platos entregados
-- y el avance de delivery/recojo. No ve caja, pagos ni gastos.
-- (Ejecutar después de 0016a)
-- =====================================================================
drop policy if exists mesas_sel   on mesas;
drop policy if exists pedidos_sel on pedidos;
drop policy if exists pedidos_upd on pedidos;
drop policy if exists items_sel   on pedido_items;
drop policy if exists items_upd   on pedido_items;

create policy mesas_sel   on mesas        for select using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja,despacho}'));
create policy pedidos_sel on pedidos      for select using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja,despacho}'));
create policy pedidos_upd on pedidos      for update using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja,despacho}'));
create policy items_sel   on pedido_items for select using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja,despacho}'));
create policy items_upd   on pedido_items for update using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja,despacho}'));
