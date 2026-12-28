-- =====================================================================
-- Stock opcional por producto (docs/NEGOCIO.md §18)
--   stock null                → sin límite (como siempre)
--   stock + stock_fecha null  → unidades que continúan día a día (gaseosas: no se preparan en cocina)
--   stock + stock_fecha       → porciones que valen SOLO ese día (platos de cocina)
-- El stock NO bloquea la venta: puede quedar negativo (se vendió más de lo contado).
-- Requiere 0018. EJECUTAR ANTES de publicar la versión de la app que lo usa.
-- =====================================================================
alter table productos
  add column if not exists stock       int,
  add column if not exists stock_fecha date;

-- Solo se devuelve al stock lo que de verdad se descontó
alter table pedido_items add column if not exists stock_descontado boolean not null default false;

-- Stock que cuenta hoy (null = sin límite; el de otro día ya no vale)
create or replace function stock_vigente(p_stock int, p_fecha date, p_hoy date) returns int
language sql immutable as $$ select case when p_fecha is null or p_fecha = p_hoy then p_stock end $$;

create or replace function hoy_negocio(p_negocio uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone zona_horaria)::date from negocios where id = p_negocio
$$;

-- ---------- Descontar al registrar el pedido (mesa, recojo, delivery y platos del menú) ----------
create or replace function item_descontar_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_prod productos%rowtype;
begin
  if new.producto_id is null or new.estado = 'anulado' then return new; end if;
  select * into v_prod from productos where id = new.producto_id;
  if stock_vigente(v_prod.stock, v_prod.stock_fecha, hoy_negocio(v_prod.negocio_id)) is null then return new; end if;

  -- Un pedido a la vez por negocio: dos mozos no se pisan ni se bloquean entre sí
  perform pg_advisory_xact_lock(hashtext(v_prod.negocio_id::text));
  update productos set stock = stock - new.cantidad where id = v_prod.id and stock is not null;
  new.stock_descontado := found;
  return new;
end $$;
drop trigger if exists t_items_stock on pedido_items;
create trigger t_items_stock before insert on pedido_items for each row execute function item_descontar_stock();

-- ---------- Devolver al anular ----------
-- Lo que no pasa por cocina (gaseosa) vuelve siempre; un plato, solo si cocina aún no lo marcó Listo.
create or replace function item_devolver_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.negocio_id::text));
  update productos set stock = stock + old.cantidad
   where id = old.producto_id
     and stock_vigente(stock, stock_fecha, hoy_negocio(negocio_id)) is not null
     and (not prepara_cocina or old.estado in ('pendiente', 'enviado', 'preparando'));
  new.stock_descontado := false;
  return new;
end $$;
drop trigger if exists t_items_stock_devolver on pedido_items;
create trigger t_items_stock_devolver before update of estado on pedido_items for each row
  when (new.estado = 'anulado' and old.estado <> 'anulado' and old.stock_descontado)
  execute function item_devolver_stock();

-- ---------- Si cambia "Se prepara en cocina", el stock vigente cambia de tipo ----------
create or replace function producto_tipo_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.stock := stock_vigente(new.stock, new.stock_fecha, hoy_negocio(new.negocio_id));
  new.stock_fecha := case when new.stock is not null and new.prepara_cocina then hoy_negocio(new.negocio_id) end;
  return new;
end $$;
drop trigger if exists t_productos_tipo_stock on productos;
create trigger t_productos_tipo_stock before update of prepara_cocina on productos for each row
  when (old.prepara_cocina is distinct from new.prepara_cocina)
  execute function producto_tipo_stock();

-- ---------- Indicar el stock ----------
-- p_stock null = sin límite. Admin y caja: todo. Cocina: solo lo que ella prepara (vale por hoy).
create or replace function ajustar_stock(p_producto uuid, p_stock int) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_prod productos%rowtype;
begin
  select * into v_prod from productos where id = p_producto and activo;
  if not found then raise exception 'Producto no encontrado'; end if;
  if not (tiene_rol(v_prod.negocio_id, '{admin,caja}')
          or (v_prod.prepara_cocina and tiene_rol(v_prod.negocio_id, '{cocina}'))) then
    raise exception 'No tienes permiso para cambiar este stock';
  end if;
  if p_stock < 0 then raise exception 'El stock no puede ser negativo'; end if;

  update productos
     set stock = p_stock,
         stock_fecha = case when p_stock is not null and prepara_cocina then hoy_negocio(negocio_id) end
   where id = p_producto;
end $$;
revoke execute on function ajustar_stock(uuid, int) from public, anon;
grant execute on function ajustar_stock(uuid, int) to authenticated;

-- ---------- Carta pública: con stock 0 el cliente ve "Agotado" (nunca cuántos quedan) ----------
create or replace function carta_publica(p_slug text, p_token text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_neg negocios%rowtype;
  v_hoy date;
  r     jsonb;
begin
  select * into v_neg from negocios where slug = lower(p_slug) and activo;
  if not found then return null; end if;
  v_hoy := (now() at time zone v_neg.zona_horaria)::date;

  select jsonb_build_object(
    'negocio', jsonb_build_object(
      'nombre', v_neg.nombre, 'slug', v_neg.slug, 'direccion', v_neg.direccion, 'telefono', v_neg.telefono,
      'precio_menu', v_neg.precio_menu, 'hora_apertura', to_char(v_neg.hora_apertura, 'HH24:MI'),
      'hora_cierre', to_char(v_neg.hora_cierre, 'HH24:MI')),
    'mesa', (select jsonb_build_object('numero', m.numero, 'zona', z.nombre)
               from mesas m left join zonas z on z.id = m.zona_id
              where p_token is not null and m.qr_token = p_token and m.negocio_id = v_neg.id and m.activo),
    'categorias', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre) order by c.orden, c.nombre)
                              from categorias c where c.negocio_id = v_neg.id and c.activo), '[]'::jsonb),
    'productos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'categoria_id', p.categoria_id, 'nombre', p.nombre, 'descripcion', p.descripcion,
        'precio', p.precio,
        'precio_promo', case when p.precio_promo is not null and (p.promo_hasta is null or p.promo_hasta >= v_hoy) then p.precio_promo end,
        'promo_hasta', case when p.precio_promo is not null then p.promo_hasta end,
        'imagen_url', p.imagen_url, 'disponible', p.disponible and coalesce(stock_vigente(p.stock, p.stock_fecha, v_hoy), 1) > 0, 'destacado', p.destacado,
        'tipo_menu', p.tipo_menu, 'en_menu_hoy', (p.tipo_menu is not null and p.menu_fecha = v_hoy)
      ) order by p.nombre)
        from productos p where p.negocio_id = v_neg.id and p.activo), '[]'::jsonb)
  ) into r;
  return r;
end $$;

notify pgrst, 'reload schema';
