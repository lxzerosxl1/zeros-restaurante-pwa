-- =====================================================================
-- Dashboard y reportes: todo se agrega en la base (rápido con muchos pedidos)
-- Fechas en la zona horaria del negocio. Solo admin.
-- Ventas = pedidos PAGADOS (incluye lo fiado), por la fecha en que se hizo el pedido.
-- =====================================================================
create or replace function reporte_dashboard(p_negocio uuid, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_tz text;
  r    jsonb;
begin
  if not tiene_rol(p_negocio, '{admin}') then raise exception 'Solo el administrador puede ver los reportes'; end if;
  select zona_horaria into v_tz from negocios where id = p_negocio;

  with ped as (
    select p.id, p.tipo, p.total, p.mozo_id, (p.created_at at time zone v_tz) as ts
      from pedidos p
     where p.negocio_id = p_negocio and p.estado = 'pagado'
       and (p.created_at at time zone v_tz)::date between p_desde and p_hasta
  ),
  its as (
    select i.nombre, i.cantidad, i.precio_unitario, i.es_menu, i.es_descartable, i.item_padre_id
      from pedido_items i join ped on ped.id = i.pedido_id
     where i.estado <> 'anulado'
  ),
  pag as (select pg.metodo, pg.monto from pagos pg join ped on ped.id = pg.pedido_id),
  gas as (select g.categoria, g.monto, g.fecha from gastos g where g.negocio_id = p_negocio and g.fecha between p_desde and p_hasta)
  select jsonb_build_object(
    'ventas',       coalesce((select sum(total) from ped), 0),
    'pedidos',      (select count(*) from ped),
    'menus',        coalesce((select sum(cantidad) from its where es_menu), 0),
    'descartables', coalesce((select sum(precio_unitario * cantidad) from its where es_descartable), 0),
    'gastos',       coalesce((select sum(monto) from gas), 0),
    'fiado_pendiente', coalesce((select sum(saldo) from saldos_fiado where negocio_id = p_negocio and saldo > 0), 0),

    'por_dia', (select coalesce(jsonb_agg(x order by x.dia), '[]') from (
        select d::date as dia, coalesce(v.total, 0) as ventas, coalesce(g.total, 0) as gastos
          from generate_series(p_desde, p_hasta, interval '1 day') d
          left join (select ts::date as dia, sum(total) as total from ped group by 1) v on v.dia = d::date
          left join (select fecha as dia, sum(monto) as total from gas group by 1) g on g.dia = d::date) x),

    'por_hora', (select coalesce(jsonb_agg(x order by x.hora), '[]') from (
        select extract(hour from ts)::int as hora, count(*) as pedidos, sum(total) as ventas from ped group by 1) x),

    'top', (select coalesce(jsonb_agg(x), '[]') from (
        select nombre, sum(cantidad) as cantidad, bool_or(item_padre_id is not null) as de_menu
          from its where not es_menu and not es_descartable
         group by nombre order by 2 desc, 1 limit 10) x),

    'por_tipo', (select coalesce(jsonb_agg(x), '[]') from (
        select tipo, count(*) as pedidos, sum(total) as ventas from ped group by tipo) x),

    'por_metodo', (select coalesce(jsonb_agg(x), '[]') from (
        select case when metodo::text = 'plin' then 'yape' else metodo::text end as metodo, sum(monto) as monto
          from pag group by 1) x),

    'por_mozo', (select coalesce(jsonb_agg(x), '[]') from (
        select coalesce(nullif(pf.nombre, ''), 'Sin mozo') as nombre, count(*) as pedidos, sum(ped.total) as ventas
          from ped left join perfiles pf on pf.id = ped.mozo_id
         group by 1 order by 3 desc) x),

    'gastos_categoria', (select coalesce(jsonb_agg(x), '[]') from (
        select categoria, sum(monto) as monto from gas group by 1 order by 2 desc) x)
  ) into r;

  return r;
end $$;

grant execute on function reporte_dashboard(uuid, date, date) to authenticated;
