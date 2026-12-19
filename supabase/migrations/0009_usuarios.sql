-- =====================================================================
-- Negocio y usuarios: correo en perfiles + relación miembros → perfiles
-- =====================================================================
alter table perfiles add column if not exists email text;

-- Perfiles para usuarios que aún no tengan (creados antes del trigger)
insert into perfiles (id, nombre, email)
select u.id, coalesce(u.raw_user_meta_data->>'nombre', split_part(u.email, '@', 1)), u.email
  from auth.users u
 where not exists (select 1 from perfiles p where p.id = u.id);

update perfiles p set email = u.email from auth.users u where u.id = p.id and p.email is distinct from u.email;

-- El trigger de registro ahora guarda también el correo
create or replace function crear_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into perfiles (id, nombre, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;

-- Permite leer miembros con su nombre y correo en una sola consulta
alter table miembros drop constraint if exists miembros_perfil_fk;
alter table miembros add constraint miembros_perfil_fk foreign key (usuario_id) references perfiles(id) on delete cascade;

-- El admin puede editar el nombre de los usuarios de su negocio
create policy perfiles_upd_admin on perfiles for update using (
  exists (select 1 from miembros m where m.usuario_id = perfiles.id and tiene_rol(m.negocio_id, '{admin}'))
);

-- Nunca dejar un negocio sin administrador activo
create or replace function proteger_ultimo_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_neg uuid := coalesce(old.negocio_id, new.negocio_id);
begin
  if old.rol = 'admin' and old.activo
     and (tg_op = 'DELETE' or new.rol <> 'admin' or not new.activo)
     and not exists (select 1 from miembros where negocio_id = v_neg and rol = 'admin' and activo and id <> old.id) then
    raise exception 'El negocio debe tener al menos un administrador activo';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists t_ultimo_admin on miembros;
create trigger t_ultimo_admin before update or delete on miembros for each row execute function proteger_ultimo_admin();
