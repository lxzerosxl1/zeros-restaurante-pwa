-- =====================================================================
-- Restaurante José · Esquema inicial (multi-negocio)
-- Ejecutar en Supabase → SQL Editor (una sola vez, en un proyecto nuevo).
-- Seguridad: cada tabla tiene negocio_id y RLS; un usuario solo ve los
-- negocios donde es miembro, y solo puede hacer lo que su rol permite.
-- =====================================================================

-- ---------- Tipos ----------
create type rol_usuario      as enum ('admin', 'mozo', 'cocina', 'caja', 'cliente');
create type estado_mesa      as enum ('libre', 'ocupada', 'por_cobrar');
create type tipo_pedido      as enum ('mesa', 'para_llevar', 'delivery');
create type estado_pedido    as enum ('abierto', 'en_cocina', 'listo', 'entregado', 'pagado', 'anulado');
create type estado_item      as enum ('pendiente', 'enviado', 'preparando', 'listo', 'entregado', 'anulado');
create type metodo_pago      as enum ('efectivo', 'yape', 'plin', 'tarjeta', 'transferencia');
create type estado_caja      as enum ('abierta', 'cerrada');

-- ---------- Utilidad: updated_at ----------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- Negocios y usuarios ----------
create table negocios (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null,
  ruc         text,
  direccion   text,
  telefono    text,
  moneda      text not null default 'PEN',
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table perfiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  nombre      text not null default '',
  telefono    text,
  created_at  timestamptz not null default now()
);

create table miembros (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references negocios(id) on delete cascade,
  usuario_id  uuid not null references auth.users(id) on delete cascade,
  rol         rol_usuario not null,
  activo      boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (negocio_id, usuario_id)
);
create index on miembros (usuario_id);

-- Crea el perfil automáticamente al registrar un usuario (nombre desde metadata)
create or replace function crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, nombre) values (new.id, coalesce(new.raw_user_meta_data->>'nombre', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function crear_perfil();

-- ---------- Funciones de permisos (usadas por RLS) ----------
create or replace function es_miembro(n uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembros where negocio_id = n and usuario_id = auth.uid() and activo);
$$;

create or replace function tiene_rol(n uuid, roles rol_usuario[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from miembros where negocio_id = n and usuario_id = auth.uid() and activo and rol = any(roles));
$$;

-- Crea un negocio y deja al usuario actual como admin
create or replace function crear_negocio(p_nombre text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  insert into negocios (nombre) values (p_nombre) returning id into v_id;
  insert into miembros (negocio_id, usuario_id, rol) values (v_id, auth.uid(), 'admin');
  return v_id;
end $$;

-- ---------- Carta ----------
create table categorias (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references negocios(id) on delete cascade,
  nombre      text not null,
  orden       int not null default 0,
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);
create index on categorias (negocio_id);

create table productos (
  id           uuid primary key default gen_random_uuid(),
  negocio_id   uuid not null references negocios(id) on delete cascade,
  categoria_id uuid references categorias(id) on delete set null,
  nombre       text not null,
  descripcion  text,
  precio       numeric(10,2) not null check (precio >= 0),
  imagen_url   text,
  disponible   boolean not null default true,   -- se acabó hoy → false
  activo       boolean not null default true,   -- dado de baja → false
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index on productos (negocio_id, categoria_id);
create trigger t_productos_upd before update on productos for each row execute function set_updated_at();

-- ---------- Salón ----------
create table zonas (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references negocios(id) on delete cascade,
  nombre      text not null,
  orden       int not null default 0
);
create index on zonas (negocio_id);

create table mesas (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references negocios(id) on delete cascade,
  zona_id     uuid references zonas(id) on delete set null,
  numero      text not null,
  capacidad   int not null default 4,
  estado      estado_mesa not null default 'libre',
  activo      boolean not null default true,
  updated_at  timestamptz not null default now(),
  unique (negocio_id, numero)
);
create trigger t_mesas_upd before update on mesas for each row execute function set_updated_at();

create table clientes (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references negocios(id) on delete cascade,
  usuario_id  uuid references auth.users(id) on delete set null, -- si el cliente tiene cuenta
  nombre      text not null,
  documento   text,
  telefono    text,
  direccion   text,
  created_at  timestamptz not null default now()
);
create index on clientes (negocio_id);

-- ---------- Caja ----------
create table cajas (
  id              uuid primary key default gen_random_uuid(),
  negocio_id      uuid not null references negocios(id) on delete cascade,
  estado          estado_caja not null default 'abierta',
  abierta_por     uuid not null references auth.users(id),
  abierta_en      timestamptz not null default now(),
  monto_inicial   numeric(10,2) not null default 0,
  cerrada_por     uuid references auth.users(id),
  cerrada_en      timestamptz,
  monto_declarado numeric(10,2),
  observacion     text
);
-- Solo una caja abierta por negocio
create unique index una_caja_abierta on cajas (negocio_id) where estado = 'abierta';

-- ---------- Pedidos ----------
create table pedidos (
  id               uuid primary key default gen_random_uuid(),
  negocio_id       uuid not null references negocios(id) on delete cascade,
  numero           int not null,
  tipo             tipo_pedido not null default 'mesa',
  estado           estado_pedido not null default 'abierto',
  mesa_id          uuid references mesas(id) on delete set null,
  cliente_id       uuid references clientes(id) on delete set null,
  mozo_id          uuid references auth.users(id),
  caja_id          uuid references cajas(id),
  personas         int,
  nota             text,
  direccion_entrega text,
  total            numeric(10,2) not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (negocio_id, numero)
);
create index on pedidos (negocio_id, estado);
create index on pedidos (mesa_id) where estado not in ('pagado', 'anulado');
create trigger t_pedidos_upd before update on pedidos for each row execute function set_updated_at();

-- Número correlativo por negocio
create or replace function numerar_pedido() returns trigger language plpgsql as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.negocio_id::text));
  select coalesce(max(numero), 0) + 1 into new.numero from pedidos where negocio_id = new.negocio_id;
  return new;
end $$;
create trigger t_pedidos_numero before insert on pedidos for each row execute function numerar_pedido();

create table pedido_items (
  id               uuid primary key default gen_random_uuid(),
  negocio_id       uuid not null references negocios(id) on delete cascade,
  pedido_id        uuid not null references pedidos(id) on delete cascade,
  producto_id      uuid references productos(id) on delete set null,
  nombre           text not null,              -- copia del nombre al momento de pedir
  precio_unitario  numeric(10,2) not null,     -- copia del precio al momento de pedir
  cantidad         int not null default 1 check (cantidad > 0),
  nota             text,                       -- "sin cebolla", "término medio"…
  estado           estado_item not null default 'pendiente',
  enviado_en       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index on pedido_items (pedido_id);
create index on pedido_items (negocio_id, estado);
create trigger t_items_upd before update on pedido_items for each row execute function set_updated_at();

-- negocio_id del ítem = el del pedido (evita mezclar negocios)
create or replace function item_negocio() returns trigger language plpgsql as $$
begin
  select negocio_id into new.negocio_id from pedidos where id = new.pedido_id;
  return new;
end $$;
create trigger t_items_negocio before insert on pedido_items for each row execute function item_negocio();

-- Total del pedido = suma de ítems no anulados
create or replace function recalcular_total() returns trigger language plpgsql as $$
declare v_pedido uuid := coalesce(new.pedido_id, old.pedido_id);
begin
  update pedidos set total = coalesce((
    select sum(precio_unitario * cantidad) from pedido_items where pedido_id = v_pedido and estado <> 'anulado'
  ), 0) where id = v_pedido;
  return null;
end $$;
create trigger t_items_total after insert or update or delete on pedido_items
  for each row execute function recalcular_total();

-- ---------- Pagos y gastos ----------
create table pagos (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references negocios(id) on delete cascade,
  pedido_id   uuid not null references pedidos(id) on delete cascade,
  caja_id     uuid references cajas(id),
  metodo      metodo_pago not null,
  monto       numeric(10,2) not null check (monto > 0),
  recibido    numeric(10,2),                   -- efectivo entregado (para el vuelto)
  cajero_id   uuid references auth.users(id),
  created_at  timestamptz not null default now()
);
create index on pagos (negocio_id, created_at);

create table gastos (
  id             uuid primary key default gen_random_uuid(),
  negocio_id     uuid not null references negocios(id) on delete cascade,
  caja_id        uuid references cajas(id),
  categoria      text not null,                -- insumos, servicios, personal…
  descripcion    text,
  monto          numeric(10,2) not null check (monto > 0),
  fecha          date not null default current_date,
  registrado_por uuid references auth.users(id),
  created_at     timestamptz not null default now()
);
create index on gastos (negocio_id, fecha);

-- =====================================================================
-- RLS
-- =====================================================================
alter table negocios     enable row level security;
alter table perfiles     enable row level security;
alter table miembros     enable row level security;
alter table categorias   enable row level security;
alter table productos    enable row level security;
alter table zonas        enable row level security;
alter table mesas        enable row level security;
alter table clientes     enable row level security;
alter table cajas        enable row level security;
alter table pedidos      enable row level security;
alter table pedido_items enable row level security;
alter table pagos        enable row level security;
alter table gastos       enable row level security;

-- Negocios: los ve quien es miembro; solo admin edita (se crean con crear_negocio)
create policy negocios_sel on negocios for select using (es_miembro(id));
create policy negocios_upd on negocios for update using (tiene_rol(id, '{admin}'));

-- Perfiles: el propio, o los de compañeros del mismo negocio
create policy perfiles_sel on perfiles for select using (
  id = auth.uid() or exists (
    select 1 from miembros a join miembros b on a.negocio_id = b.negocio_id
    where a.usuario_id = auth.uid() and b.usuario_id = perfiles.id
  )
);
create policy perfiles_upd on perfiles for update using (id = auth.uid());

-- Miembros: se ven entre compañeros; solo admin gestiona
create policy miembros_sel on miembros for select using (usuario_id = auth.uid() or es_miembro(negocio_id));
create policy miembros_ins on miembros for insert with check (tiene_rol(negocio_id, '{admin}'));
create policy miembros_upd on miembros for update using (tiene_rol(negocio_id, '{admin}'));
create policy miembros_del on miembros for delete using (tiene_rol(negocio_id, '{admin}'));

-- Carta y salón: todos los miembros leen; admin escribe
create policy categorias_sel on categorias for select using (es_miembro(negocio_id));
create policy categorias_all on categorias for all using (tiene_rol(negocio_id, '{admin}')) with check (tiene_rol(negocio_id, '{admin}'));
create policy productos_sel  on productos  for select using (es_miembro(negocio_id));
create policy productos_all  on productos  for all using (tiene_rol(negocio_id, '{admin}')) with check (tiene_rol(negocio_id, '{admin}'));
-- Cocina y caja pueden marcar un producto como agotado
create policy productos_disp on productos for update using (tiene_rol(negocio_id, '{cocina,caja}'));
create policy zonas_sel      on zonas      for select using (es_miembro(negocio_id));
create policy zonas_all      on zonas      for all using (tiene_rol(negocio_id, '{admin}')) with check (tiene_rol(negocio_id, '{admin}'));

-- Mesas: personal lee; mozo y caja cambian el estado; admin crea/borra
create policy mesas_sel on mesas for select using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja}'));
create policy mesas_upd on mesas for update using (tiene_rol(negocio_id, '{admin,mozo,caja}'));
create policy mesas_ins on mesas for insert with check (tiene_rol(negocio_id, '{admin}'));
create policy mesas_del on mesas for delete using (tiene_rol(negocio_id, '{admin}'));

-- Clientes
create policy clientes_sel on clientes for select using (tiene_rol(negocio_id, '{admin,mozo,caja}') or usuario_id = auth.uid());
create policy clientes_ins on clientes for insert with check (tiene_rol(negocio_id, '{admin,mozo,caja}'));
create policy clientes_upd on clientes for update using (tiene_rol(negocio_id, '{admin,mozo,caja}'));
create policy clientes_del on clientes for delete using (tiene_rol(negocio_id, '{admin}'));

-- Pedidos e ítems: mozo/caja crean; cocina actualiza estados; solo admin borra
create policy pedidos_sel on pedidos for select using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja}'));
create policy pedidos_ins on pedidos for insert with check (tiene_rol(negocio_id, '{admin,mozo,caja}'));
create policy pedidos_upd on pedidos for update using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja}'));
create policy pedidos_del on pedidos for delete using (tiene_rol(negocio_id, '{admin}'));

create policy items_sel on pedido_items for select using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja}'));
create policy items_ins on pedido_items for insert with check (
  exists (select 1 from pedidos p where p.id = pedido_id and tiene_rol(p.negocio_id, '{admin,mozo,caja}'))
);
create policy items_upd on pedido_items for update using (tiene_rol(negocio_id, '{admin,mozo,cocina,caja}'));
create policy items_del on pedido_items for delete using (tiene_rol(negocio_id, '{admin}'));

-- Caja, pagos y gastos: solo admin y caja
create policy cajas_all  on cajas  for all using (tiene_rol(negocio_id, '{admin,caja}')) with check (tiene_rol(negocio_id, '{admin,caja}'));
create policy pagos_all  on pagos  for all using (tiene_rol(negocio_id, '{admin,caja}')) with check (tiene_rol(negocio_id, '{admin,caja}'));
create policy gastos_all on gastos for all using (tiene_rol(negocio_id, '{admin,caja}')) with check (tiene_rol(negocio_id, '{admin,caja}'));

-- =====================================================================
-- Tiempo real: mozo → cocina → caja
-- =====================================================================
alter table pedido_items replica identity full;
alter table pedidos      replica identity full;
alter publication supabase_realtime add table pedidos, pedido_items, mesas;
