-- =====================================================================
-- Fase 1 · Carta pública + QR por mesa (docs/NEGOCIO.md §17)
-- La carta se lee SOLO por la función carta_publica(): nunca se abren las tablas
-- a usuarios sin sesión, y solo salen datos públicos (nada de costos, pedidos ni personal).
-- =====================================================================

-- ---------- Negocio: dirección web de su carta y horario de pedidos online ----------
alter table negocios
  add column if not exists slug           text,
  add column if not exists hora_apertura  time not null default '08:00',
  add column if not exists hora_cierre    time not null default '17:00';

-- "Restaurante José" → "restaurante-jose" (si se repite, se agrega un trozo del id)
create or replace function slug_de(p text) returns text language sql immutable as $$
  select trim(both '-' from regexp_replace(translate(lower(coalesce(p, '')), 'áéíóúàèìòùäëïöüñç', 'aeiouaeiouaeiounc'), '[^a-z0-9]+', '-', 'g'));
$$;

update negocios set slug = slug_de(nombre) where slug is null;
update negocios n set slug = n.slug || '-' || left(n.id::text, 4)
 where exists (select 1 from negocios o where o.slug = n.slug and o.id < n.id);
alter table negocios alter column slug set not null;
create unique index if not exists negocios_slug_key on negocios (slug);
alter table negocios add constraint negocios_slug_formato check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

-- Negocios nuevos reciben su slug solo
create or replace function negocio_slug() returns trigger language plpgsql as $$
begin
  if new.slug is null or new.slug = '' then
    new.slug := slug_de(new.nombre);
    if exists (select 1 from negocios where slug = new.slug) then new.slug := new.slug || '-' || left(new.id::text, 4); end if;
  end if;
  return new;
end $$;
drop trigger if exists t_negocio_slug on negocios;
create trigger t_negocio_slug before insert on negocios for each row execute function negocio_slug();

-- ---------- Mesa: código secreto del QR (se puede regenerar si alguien lo copia) ----------
alter table mesas add column if not exists qr_token text;
update mesas set qr_token = left(replace(gen_random_uuid()::text, '-', ''), 16) where qr_token is null;
alter table mesas alter column qr_token set default left(replace(gen_random_uuid()::text, '-', ''), 16);
alter table mesas alter column qr_token set not null;
create unique index if not exists mesas_qr_token_key on mesas (qr_token);

-- ---------- Productos: destacado y promoción con vigencia ----------
alter table productos
  add column if not exists destacado    boolean not null default false,
  add column if not exists precio_promo numeric(10,2) check (precio_promo is null or precio_promo >= 0),
  add column if not exists promo_hasta  date;

-- ---------- Carta pública ----------
-- p_token: código QR de la mesa (opcional). Devuelve negocio, mesa (si el código es válido), categorías y productos.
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
        'imagen_url', p.imagen_url, 'disponible', p.disponible, 'destacado', p.destacado,
        'tipo_menu', p.tipo_menu, 'en_menu_hoy', (p.tipo_menu is not null and p.menu_fecha = v_hoy)
      ) order by p.nombre)
        from productos p where p.negocio_id = v_neg.id and p.activo), '[]'::jsonb)
  ) into r;
  return r;
end $$;

grant usage on schema public to anon;
grant execute on function carta_publica(text, text) to anon, authenticated;

-- ---------- enviar_pedido: cobrar el precio de promoción vigente (mozo y, luego, pedidos online) ----------
create or replace function enviar_pedido(
  p_negocio        uuid,
  p_pedido         uuid,          -- null = nuevo (o el abierto de la mesa)
  p_tipo           tipo_pedido,
  p_mesa           uuid,
  p_cliente_nombre text,
  p_items          jsonb          -- [{producto_id, cantidad, nota}] o [{entrada_id, segundo_id, cantidad, nota_entrada, nota_segundo}]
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
      values (p_negocio, v_pedido.id, 'Menú', v_neg.precio_menu, v_cant, null, true, 'enviado', now())
      returning id into v_padre;

      insert into pedido_items (negocio_id, pedido_id, producto_id, nombre, precio_unitario, cantidad, nota, item_padre_id, estado, enviado_en)
      values (p_negocio, v_pedido.id, v_ent.id, v_ent.nombre, 0, v_cant,
              coalesce(nullif(trim(v_item->>'nota_entrada'), ''), v_nota), v_padre, 'enviado', now()),
             (p_negocio, v_pedido.id, v_seg.id, v_seg.nombre, 0, v_cant,
              coalesce(nullif(trim(v_item->>'nota_segundo'), ''), v_nota), v_padre, 'enviado', now());

      v_descartables := v_descartables + v_cant;
    else
      select * into v_prod from productos where id = (v_item->>'producto_id')::uuid and negocio_id = p_negocio and activo;
      if v_prod.id is null then raise exception 'Producto no encontrado'; end if;
      if not v_prod.disponible then raise exception '« % » está agotado', v_prod.nombre; end if;

      insert into pedido_items (negocio_id, pedido_id, producto_id, nombre, precio_unitario, cantidad, nota, estado, enviado_en)
      values (p_negocio, v_pedido.id, v_prod.id, v_prod.nombre,
              -- precio de promoción vigente, si tiene
              case when v_prod.precio_promo is not null and (v_prod.promo_hasta is null or v_prod.promo_hasta >= v_hoy)
                   then v_prod.precio_promo else v_prod.precio end,
              v_cant, v_nota, 'enviado', now());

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

