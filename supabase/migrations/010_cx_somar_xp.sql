-- Aplicada em 22/12/2026 (cx_somar_xp_atomico): soma de XP numa única operação, sem perder pontos
-- quando duas respostas chegam ao mesmo tempo.
create or replace function public.cx_somar_xp(p_user uuid, p_pontos int)
returns int language sql security definer set search_path = public as $$
  insert into cx_perfis (user_id, xp) values (p_user, greatest(p_pontos, 0))
  on conflict (user_id) do update set xp = coalesce(cx_perfis.xp, 0) + p_pontos
  returning xp;
$$;
revoke all on function public.cx_somar_xp(uuid, int) from public, anon, authenticated;
