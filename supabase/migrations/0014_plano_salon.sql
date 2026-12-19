-- =====================================================================
-- Plano del salón (Vue Flow): posición, tamaño y forma de cada mesa
-- + elementos fijos para orientarse (barra, cocina, puerta, baños, caja…)
-- Cada zona tiene su propio plano.
-- =====================================================================
create type forma_mesa as enum ('cuadrada', 'redonda', 'rectangular');

alter table mesas
  add column if not exists pos_x numeric,
  add column if not exists pos_y numeric,
  add column if not exists ancho int not null default 110,
  add column if not exists alto  int not null default 110,
  add column if not exists forma forma_mesa not null default 'cuadrada';

create table elementos_salon (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references negocios(id) on delete cascade,
  zona_id     uuid references zonas(id) on delete cascade,  -- null = plano sin zona
  tipo        text not null check (tipo in ('barra', 'cocina', 'puerta', 'bano', 'caja', 'pared', 'planta', 'texto')),
  etiqueta    text,
  pos_x       numeric not null default 0,
  pos_y       numeric not null default 0,
  ancho       int not null default 160,
  alto        int not null default 60,
  created_at  timestamptz not null default now()
);
create index on elementos_salon (negocio_id, zona_id);

alter table elementos_salon enable row level security;
create policy elementos_sel on elementos_salon for select using (es_miembro(negocio_id));
create policy elementos_all on elementos_salon for all
  using (tiene_rol(negocio_id, '{admin}')) with check (tiene_rol(negocio_id, '{admin}'));
grant select, insert, update, delete on elementos_salon to authenticated;
grant all on elementos_salon to service_role;
