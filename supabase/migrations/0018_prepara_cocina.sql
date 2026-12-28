-- =====================================================================
-- Productos que NO pasan por cocina (docs/NEGOCIO.md §4)
-- Ej.: gaseosa de 1 L. El mozo la toma y la lleva directo; cocina no la ve.
-- Se configura en Carta → producto → "Se prepara en cocina".
-- EJECUTAR ANTES de publicar la versión de la app que trae esa opción.
-- =====================================================================
alter table productos add column if not exists prepara_cocina boolean not null default true;

-- Al registrar un pedido, el producto que no se prepara entra ya como "entregado" (igual que el descartable):
-- no aparece en cocina ni en "Para llevar ahora", se cobra normal y no demora los pedidos de recojo o delivery.
create or replace function item_sin_cocina() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'enviado' and new.producto_id is not null
     and exists (select 1 from productos where id = new.producto_id and not prepara_cocina) then
    new.estado := 'entregado';
  end if;
  return new;
end $$;
drop trigger if exists t_items_sin_cocina on pedido_items;
create trigger t_items_sin_cocina before insert on pedido_items for each row execute function item_sin_cocina();

-- La API de Supabase reconoce la columna nueva al instante
notify pgrst, 'reload schema';
