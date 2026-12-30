-- 0020 · Cambiar un pedido de mesa (el cliente se cambió de sitio). docs/NEGOCIO.md §3
-- Solo a una mesa LIBRE (sin pedido abierto). Lo hacen admin y mozo.
-- Todo en un paso: el pedido pasa a la mesa nueva con todos sus platos; la anterior queda libre y la nueva
-- toma el estado que tenía la anterior (ocupada o por cobrar). Cocina, Pasada y Caja leen la mesa del pedido.

create or replace function cambiar_mesa(p_pedido uuid, p_mesa uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_pedido pedidos%rowtype;
  v_origen mesas%rowtype;
  v_destino mesas%rowtype;
begin
  select * into v_pedido from pedidos where id = p_pedido for update;
  if not found then raise exception 'El pedido no existe'; end if;
  if not tiene_rol(v_pedido.negocio_id, '{admin,mozo}') then raise exception 'No tienes permiso para cambiar de mesa'; end if;
  if v_pedido.tipo <> 'mesa' or v_pedido.mesa_id is null then raise exception 'Solo los pedidos de mesa se pueden cambiar de mesa'; end if;
  if v_pedido.estado in ('pagado', 'anulado') then raise exception 'El pedido ya está cerrado'; end if;
  if v_pedido.mesa_id = p_mesa then raise exception 'El pedido ya está en esa mesa'; end if;

  -- Bloquea las dos mesas siempre en el mismo orden (evita bloqueos cruzados entre dos mozos)
  perform 1 from mesas where id in (v_pedido.mesa_id, p_mesa) order by id for update;
  select * into v_origen from mesas where id = v_pedido.mesa_id;
  select * into v_destino from mesas where id = p_mesa;

  if v_destino.id is null or v_destino.negocio_id <> v_pedido.negocio_id or not v_destino.activo then
    raise exception 'La mesa elegida no existe';
  end if;
  if v_destino.estado <> 'libre'
     or exists (select 1 from pedidos where mesa_id = p_mesa and estado not in ('pagado', 'anulado')) then
    raise exception 'La mesa % ya está ocupada: elige otra', v_destino.numero;
  end if;

  update pedidos set mesa_id = p_mesa where id = p_pedido;
  update mesas set estado = case when v_origen.estado = 'por_cobrar' then 'por_cobrar'::estado_mesa else 'ocupada'::estado_mesa end
    where id = p_mesa;
  update mesas set estado = 'libre' where id = v_origen.id;
end $$;

grant execute on function cambiar_mesa(uuid, uuid) to authenticated;
