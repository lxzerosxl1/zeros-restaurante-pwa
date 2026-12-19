-- =====================================================================
-- Fase 4 · Pedido del mozo
-- enviar_pedido(): crea/actualiza el pedido en UNA transacción. Los precios
-- salen de la base (no del celular), valida el menú de hoy, agrega el
-- descartable para llevar automáticamente y ocupa la mesa.
-- =====================================================================
alter table productos add column lleva_descartable boolean not null default true; -- bebidas: false
alter table negocios  add column zona_horaria text not null default 'America/Lima';
alter table pedidos   add column cliente_nombre text;                               -- para llevar / recojo

create or replace function enviar_pedido(
  p_negocio        uuid,
  p_pedido         uuid,          -- null = nuevo (o el abierto de la mesa)
  p_tipo           tipo_pedido,
  p_mesa           uuid,
  p_cliente_nombre text,
  p_items          jsonb          -- [{producto_id, cantidad, nota}] o [{entrada_id, segundo_id, cantidad, nota}]
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_neg          negocios%rowtype;
  v_hoy          date;
  v_pedido       pedidos%rowtype;
  v_item         jsonb;
  v_cant         int;
  v_nota         text;
  v_prod         productos%rowtype;
  v_ent          productos%rowtype;
  v_seg          productos%rowtype;
  v_padre        uuid;
  v_descartables int := 0;
  v_desc_id      uuid;
begin
  if not tiene_rol(p_negocio, '{admin,mozo,caja}') then
    raise exception 'No tienes permiso para tomar pedidos en este negocio';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'El pedido no tiene productos';
  end if;

  select * into v_neg from negocios where id = p_negocio;
  v_hoy := (now() at time zone v_neg.zona_horaria)::date;

  -- 1. Pedido: el indicado, el abierto de la mesa o uno nuevo
  if p_pedido is not null then
    select * into v_pedido from pedidos where id = p_pedido and negocio_id = p_negocio for update;
    if not found then raise exception 'Pedido no encontrado'; end if;
    if v_pedido.estado in ('pagado', 'anulado') then raise exception 'El pedido ya está cerrado'; end if;
  elsif p_mesa is not null then
    select * into v_pedido from pedidos
     where mesa_id = p_mesa and negocio_id = p_negocio and estado not in ('pagado', 'anulado')
     order by created_at desc limit 1 for update;
  end if;

  if v_pedido.id is null then
    if p_tipo = 'mesa' and p_mesa is null then raise exception 'Elige una mesa'; end if;
    insert into pedidos (negocio_id, numero, tipo, mesa_id, mozo_id, cliente_nombre, estado)
    values (p_negocio, 0, p_tipo, case when p_tipo = 'mesa' then p_mesa end, auth.uid(),
            nullif(trim(p_cliente_nombre), ''), 'en_cocina')
    returning * into v_pedido;
  else
    update pedidos set estado = 'en_cocina' where id = v_pedido.id;
  end if;

  if v_pedido.mesa_id is not null then
    update mesas set estado = 'ocupada' where id = v_pedido.mesa_id and estado = 'libre';
  end if;

  -- 2. Ítems
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_cant := greatest(coalesce((v_item->>'cantidad')::int, 1), 1);
    v_nota := nullif(trim(v_item->>'nota'), '');

    if v_item ? 'entrada_id' then
      -- Menú = 1 entrada/sopa + 1 segundo del menú de hoy
      select * into v_ent from productos where id = (v_item->>'entrada_id')::uuid and negocio_id = p_negocio and activo;
      select * into v_seg from productos where id = (v_item->>'segundo_id')::uuid and negocio_id = p_negocio and activo;
      if v_ent.id is null or v_ent.tipo_menu is distinct from 'entrada' or v_ent.menu_fecha is distinct from v_hoy then
        raise exception 'La entrada elegida no está en el menú de hoy';
      end if;
      if v_seg.id is null or v_seg.tipo_menu is distinct from 'segundo' or v_seg.menu_fecha is distinct from v_hoy then
        raise exception 'El segundo elegido no está en el menú de hoy';
      end if;
      if not v_ent.disponible then raise exception '« % » está agotado', v_ent.nombre; end if;
      if not v_seg.disponible then raise exception '« % » está agotado', v_seg.nombre; end if;

      insert into pedido_items (negocio_id, pedido_id, nombre, precio_unitario, cantidad, nota, es_menu, estado, enviado_en)
      values (p_negocio, v_pedido.id, 'Menú', v_neg.precio_menu, v_cant, v_nota, true, 'enviado', now())
      returning id into v_padre;

      insert into pedido_items (negocio_id, pedido_id, producto_id, nombre, precio_unitario, cantidad, nota, item_padre_id, estado, enviado_en)
      values (p_negocio, v_pedido.id, v_ent.id, v_ent.nombre, 0, v_cant, v_nota, v_padre, 'enviado', now()),
             (p_negocio, v_pedido.id, v_seg.id, v_seg.nombre, 0, v_cant, v_nota, v_padre, 'enviado', now());

      v_descartables := v_descartables + v_cant;
    else
      select * into v_prod from productos where id = (v_item->>'producto_id')::uuid and negocio_id = p_negocio and activo;
      if v_prod.id is null then raise exception 'Producto no encontrado'; end if;
      if not v_prod.disponible then raise exception '« % » está agotado', v_prod.nombre; end if;

      insert into pedido_items (negocio_id, pedido_id, producto_id, nombre, precio_unitario, cantidad, nota, estado, enviado_en)
      values (p_negocio, v_pedido.id, v_prod.id, v_prod.nombre, v_prod.precio, v_cant, v_nota, 'enviado', now());

      if v_prod.lleva_descartable then v_descartables := v_descartables + v_cant; end if;
    end if;
  end loop;

  -- 3. Descartable para llevar (S/ 1 × menús y platos; no en mesa)
  if v_pedido.tipo <> 'mesa' and v_descartables > 0 then
    select id into v_desc_id from pedido_items
     where pedido_id = v_pedido.id and es_descartable and estado <> 'anulado' limit 1;
    if v_desc_id is null then
      insert into pedido_items (negocio_id, pedido_id, nombre, precio_unitario, cantidad, es_descartable, estado)
      values (p_negocio, v_pedido.id, 'Descartable para llevar', v_neg.precio_descartable, v_descartables, true, 'entregado');
    else
      update pedido_items set cantidad = cantidad + v_descartables where id = v_desc_id;
    end if;
  end if;

  return v_pedido.id;
end $$;

grant execute on function enviar_pedido(uuid, uuid, tipo_pedido, uuid, text, jsonb) to authenticated;

-- Agotados en vivo en el celular del mozo
alter publication supabase_realtime add table productos;
