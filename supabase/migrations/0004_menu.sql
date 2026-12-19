-- =====================================================================
-- Menú del día (entrada/sopa + segundo) y descartables para llevar.
-- Ver docs/NEGOCIO.md
-- =====================================================================
create type tipo_menu as enum ('entrada', 'segundo');

alter table negocios
  add column precio_menu        numeric(10,2) not null default 11.00,
  add column precio_descartable numeric(10,2) not null default 1.00;

-- tipo_menu: el producto puede formar parte del menú como entrada/sopa o segundo.
-- menu_fecha: día en que el admin lo puso en el menú (está "en el menú de hoy" si = hoy).
alter table productos
  add column tipo_menu  tipo_menu,
  add column menu_fecha date;

-- Menú = ítem padre (S/ 11) + 2 hijos (entrada y segundo a S/ 0) que ve la cocina.
-- Descartable = ítem que solo se cobra (no va a cocina).
alter table pedido_items
  add column item_padre_id  uuid references pedido_items(id) on delete cascade,
  add column es_menu        boolean not null default false,
  add column es_descartable boolean not null default false;
create index on pedido_items (item_padre_id);
