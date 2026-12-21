-- =====================================================================
-- Reporte de ventas detallado (página Reportes, solo admin)
-- Cada pedido cobrado con su desglose por método + cobros de fiado del periodo.
-- Fecha = fecha del pedido en la zona horaria del negocio. Plin se suma a Yape.
-- =====================================================================
create or replace function reporte_ventas(p_negocio uuid, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_tz text;
  r    jsonb;
begin
  if not tiene_rol(p_negocio, '{admin}') then raise exception 'Solo el administrador puede ver los reportes'; end if;
  if p_hasta - p_desde > 366 then raise exception 'El rango máximo es de un año'; end if;
  select zona_horaria into v_tz from negocios where id = p_negocio;

  select jsonb_build_object(
    'pedidos', coalesce((select jsonb_agg(x order by x.fecha) from (
        select p.id, p.numero,
               to_char(p.created_at at time zone v_tz, 'YYYY-MM-DD"T"HH24:MI') as fecha,
               p.tipo,
               case when p.tipo = 'mesa' then 'Mesa ' || coalesce(m.numero, '?') else coalesce(p.cliente_nombre, '') end as destino,
               coalesce(pf.nombre, '') as mozo,
               p.total,
               coalesce(sum(pg.monto) filter (where pg.metodo::text = 'efectivo'), 0)        as efectivo,
               coalesce(sum(pg.monto) filter (where pg.metodo::text in ('yape', 'plin')), 0) as yape,
               coalesce(sum(pg.monto) filter (where pg.metodo::text = 'fiado'), 0)           as fiado,
               coalesce(sum(pg.monto) filter (where pg.metodo::text in ('tarjeta', 'transferencia')), 0) as otros,
               coalesce(string_agg(distinct c.nombre, ', '), '')                            as cliente_fiado
          from pedidos p
          left join mesas m     on m.id = p.mesa_id
          left join perfiles pf on pf.id = p.mozo_id
          left join pagos pg    on pg.pedido_id = p.id
          left join clientes c  on c.id = pg.cliente_id
         where p.negocio_id = p_negocio and p.estado = 'pagado'
           and (p.created_at at time zone v_tz)::date between p_desde and p_hasta
         group by p.id, m.numero, pf.nombre) x), '[]'::jsonb),

    'abonos', coalesce((select jsonb_agg(x order by x.fecha) from (
        select to_char(a.created_at at time zone v_tz, 'YYYY-MM-DD"T"HH24:MI') as fecha,
               c.nombre as cliente,
               case when a.metodo::text = 'plin' then 'yape' else a.metodo::text end as metodo,
               a.monto
          from abonos_fiado a join clientes c on c.id = a.cliente_id
         where a.negocio_id = p_negocio
           and (a.created_at at time zone v_tz)::date between p_desde and p_hasta) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

grant execute on function reporte_ventas(uuid, date, date) to authenticated;
