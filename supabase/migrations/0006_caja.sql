-- =====================================================================
-- Fase 6 · Caja: cobrar (pago mixto), anular ítems, descartable automático
-- =====================================================================

-- Recalcula el descartable del pedido (S/ 1 × menús y platos que lo llevan; nunca en mesa)
create or replace function recalcular_descartable(p_pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_tipo   tipo_pedido;
  v_neg    uuid;
  v_cant   int := 0;
  v_desc   uuid;
  v_precio numeric(10,2);
begin
  select tipo, negocio_id into v_tipo, v_neg from pedidos where id = p_pedido;
  select id into v_desc from pedido_items where pedido_id = p_pedido and es_descartable and estado <> 'anulado' limit 1;

  if v_tipo <> 'mesa' then
    select coalesce(sum(i.cantidad), 0) into v_cant
      from pedido_items i left join productos p on p.id = i.producto_id
     where i.pedido_id = p_pedido and i.estado <> 'anulado' and i.item_padre_id is null
       and not i.es_descartable and (i.es_menu or coalesce(p.lleva_descartable, true));
  end if;

  if v_cant = 0 then
    if v_desc is not null then update pedido_items set estado = 'anulado' where id = v_desc; end if;
  elsif v_desc is null then
    select precio_descartable into v_precio from negocios where id = v_neg;
    insert into pedido_items (negocio_id, pedido_id, nombre, precio_unitario, cantidad, es_descartable, estado)
    values (v_neg, p_pedido, 'Descartable para llevar', v_precio, v_cant, true, 'entregado');
  else
    update pedido_items set cantidad = v_cant where id = v_desc;
  end if;
end $$;

-- Anula un ítem (y sus platos si es un menú). Solo admin y caja, antes de cobrar.
create or replace function anular_item(p_item uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_item   pedido_items%rowtype;
  v_pedido pedidos%rowtype;
begin
  select * into v_item from pedido_items where id = p_item;
  if not found then raise exception 'Ítem no encontrado'; end if;
  if not tiene_rol(v_item.negocio_id, '{admin,caja}') then raise exception 'Solo caja o administrador pueden anular'; end if;
  if v_item.es_descartable then raise exception 'El descartable se calcula solo'; end if;

  select * into v_pedido from pedidos where id = v_item.pedido_id for update;
  if v_pedido.estado in ('pagado', 'anulado') then raise exception 'El pedido ya está cerrado'; end if;

  update pedido_items set estado = 'anulado'
   where id = coalesce(v_item.item_padre_id, v_item.id) or item_padre_id = coalesce(v_item.item_padre_id, v_item.id);
  perform recalcular_descartable(v_pedido.id);

  -- Sin nada activo: el pedido se anula y la mesa se libera
  if not exists (select 1 from pedido_items where pedido_id = v_pedido.id and estado <> 'anulado' and not es_descartable) then
    update pedidos set estado = 'anulado' where id = v_pedido.id;
    if v_pedido.mesa_id is not null then update mesas set estado = 'libre' where id = v_pedido.mesa_id; end if;
  end if;
end $$;

-- Cobra el pedido con uno o varios pagos [{metodo, monto, recibido}] que deben sumar el total.
create or replace function cobrar_pedido(p_pedido uuid, p_pagos jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_pedido pedidos%rowtype;
  v_caja   uuid;
  v_pago   jsonb;
  v_suma   numeric(10,2) := 0;
  v_monto  numeric(10,2);
begin
  select * into v_pedido from pedidos where id = p_pedido for update;
  if not found then raise exception 'Pedido no encontrado'; end if;
  if not tiene_rol(v_pedido.negocio_id, '{admin,caja}') then raise exception 'No tienes permiso para cobrar'; end if;
  if v_pedido.estado in ('pagado', 'anulado') then raise exception 'El pedido ya está cerrado'; end if;
  if v_pedido.total <= 0 then raise exception 'El pedido no tiene importe'; end if;

  select id into v_caja from cajas where negocio_id = v_pedido.negocio_id and estado = 'abierta';
  if v_caja is null then raise exception 'Abre la caja antes de cobrar'; end if;

  if jsonb_typeof(p_pagos) is distinct from 'array' or jsonb_array_length(p_pagos) = 0 then
    raise exception 'Indica cómo se paga';
  end if;

  for v_pago in select * from jsonb_array_elements(p_pagos) loop
    v_monto := round((v_pago->>'monto')::numeric, 2);
    if v_monto is null or v_monto <= 0 then raise exception 'Monto de pago inválido'; end if;
    insert into pagos (negocio_id, pedido_id, caja_id, metodo, monto, recibido, cajero_id)
    values (v_pedido.negocio_id, v_pedido.id, v_caja, (v_pago->>'metodo')::metodo_pago, v_monto,
            nullif(v_pago->>'recibido', '')::numeric, auth.uid());
    v_suma := v_suma + v_monto;
  end loop;

  if v_suma <> v_pedido.total then
    raise exception 'Los pagos (S/ %) no coinciden con el total (S/ %)', v_suma, v_pedido.total;
  end if;

  update pedidos set estado = 'pagado', caja_id = v_caja where id = v_pedido.id;
  if v_pedido.mesa_id is not null then update mesas set estado = 'libre' where id = v_pedido.mesa_id; end if;
end $$;

grant execute on function recalcular_descartable(uuid) to authenticated;
grant execute on function anular_item(uuid) to authenticated;
grant execute on function cobrar_pedido(uuid, jsonb) to authenticated;

-- Caja ve en vivo los cobros
alter publication supabase_realtime add table pagos;
