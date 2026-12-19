-- =====================================================================
-- Gastos: categorías configurables, método y si sale de la caja del día
-- (la tabla gastos ya existía desde 0001)
-- =====================================================================
create table if not exists categorias_gasto (
  id          uuid primary key default gen_random_uuid(),
  negocio_id  uuid not null references negocios(id) on delete cascade,
  nombre      text not null,
  icono       text not null default 'receipt',
  orden       int not null default 0,
  activo      boolean not null default true,
  unique (negocio_id, nombre)
);
alter table categorias_gasto enable row level security;
create policy cat_gasto_sel on categorias_gasto for select using (tiene_rol(negocio_id, '{admin,caja}'));
create policy cat_gasto_all on categorias_gasto for all
  using (tiene_rol(negocio_id, '{admin}')) with check (tiene_rol(negocio_id, '{admin}'));
grant select, insert, update, delete on categorias_gasto to authenticated;
grant all on categorias_gasto to service_role;

alter table gastos
  add column if not exists categoria_id uuid references categorias_gasto(id) on delete set null,
  add column if not exists metodo       metodo_pago not null default 'efectivo',
  add column if not exists proveedor    text;

-- Categorías por defecto (también para cada negocio nuevo)
create or replace function crear_categorias_gasto(p_negocio uuid) returns void
language sql security definer set search_path = public as $$
  insert into categorias_gasto (negocio_id, nombre, icono, orden) values
    (p_negocio, 'Mercado / insumos', 'shopping-basket', 1),
    (p_negocio, 'Gas',               'flame',           2),
    (p_negocio, 'Luz',               'zap',             3),
    (p_negocio, 'Agua',              'droplet',         4),
    (p_negocio, 'Sueldos',           'users',           5),
    (p_negocio, 'Alquiler',          'house',           6),
    (p_negocio, 'Descartables',      'package',         7),
    (p_negocio, 'Mantenimiento',     'wrench',          8),
    (p_negocio, 'Otros',             'receipt',         9)
  on conflict (negocio_id, nombre) do nothing;
$$;
select crear_categorias_gasto(id) from negocios;

create or replace function negocio_nuevo_categorias() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform crear_categorias_gasto(new.id); return new; end $$;
drop trigger if exists t_negocio_categorias on negocios;
create trigger t_negocio_categorias after insert on negocios for each row execute function negocio_nuevo_categorias();

-- Un gasto de una caja ya cerrada no se puede tocar (cambiaría el arqueo)
create or replace function proteger_gasto_caja_cerrada() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.caja_id is not null and exists (select 1 from cajas where id = old.caja_id and estado = 'cerrada') then
    raise exception 'Este gasto pertenece a una caja ya cerrada y no se puede modificar';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists t_gasto_caja_cerrada on gastos;
create trigger t_gasto_caja_cerrada before update or delete on gastos for each row execute function proteger_gasto_caja_cerrada();

create index if not exists gastos_categoria_idx on gastos (negocio_id, categoria_id, fecha);
alter publication supabase_realtime add table gastos;
