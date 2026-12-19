-- =====================================================================
-- Despacho: seguimiento de Recojo en local y Delivery
-- preparando → listo (automático cuando cocina termina) → en_camino (delivery) → entregado
-- Independiente del cobro (estado = pagado), así sirve para pago contra entrega.
-- =====================================================================
alter table pedidos
  add column if not exists entrega_estado text check (entrega_estado in ('preparando', 'listo', 'en_camino', 'entregado')),
  add column if not exists entregado_en   timestamptz;

-- Pedidos para llevar que ya existían
update pedidos
   set entrega_estado = case when estado in ('pagado', 'entregado') then 'entregado' else 'preparando' end,
       entregado_en   = case when estado in ('pagado', 'entregado') then updated_at end
 where tipo <> 'mesa' and entrega_estado is null and estado <> 'anulado';

-- Todo pedido para llevar nace "preparando"
create or replace function pedido_entrega_inicial() returns trigger language plpgsql as $$
begin
  if new.tipo <> 'mesa' and new.entrega_estado is null then new.entrega_estado := 'preparando'; end if;
  return new;
end $$;
drop trigger if exists t_pedido_entrega on pedidos;
create trigger t_pedido_entrega before insert on pedidos for each row execute function pedido_entrega_inicial();

-- Cuando cocina termina TODOS los platos → listo; si llegan platos nuevos → vuelve a preparando
create or replace function sincronizar_entrega() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_ped   uuid := coalesce(new.pedido_id, old.pedido_id);
  v_nuevo text;
begin
  select case when exists (
           select 1 from pedido_items
            where pedido_id = v_ped and not es_menu and not es_descartable
              and estado in ('pendiente', 'enviado', 'preparando'))
         then 'preparando' else 'listo' end
    into v_nuevo;

  update pedidos set entrega_estado = v_nuevo
   where id = v_ped and tipo <> 'mesa'
     and entrega_estado in ('preparando', 'listo') and entrega_estado <> v_nuevo;
  return null;
end $$;
drop trigger if exists t_items_entrega on pedido_items;
create trigger t_items_entrega after insert or update of estado on pedido_items
  for each row execute function sincronizar_entrega();

create index if not exists pedidos_entrega_idx on pedidos (negocio_id, entrega_estado) where tipo <> 'mesa';
