-- Keep the existing selection transition and its locks. Older reactions
-- keep their original meaning and receive no inferred level of interest.
alter table public.nm_reactions
  add column interest text check (
    interest is null or
    (kind = 'keep' and interest in ('love','interesting','partial')) or
    (kind = 'pass' and interest = 'pass')
  ),
  add column concerns jsonb not null default '[]'::jsonb
    check (jsonb_typeof(concerns) = 'array' and (kind = 'keep' or concerns = '[]'::jsonb)),
  add constraint nm_partial_has_reason check (
    interest is distinct from 'partial' or jsonb_array_length(reasons) > 0 or btrim(line) <> ''
  );

-- One atomic change to the list and its supporting evidence, including
-- concerns that apply to an idea the member still wants to keep.
create or replace function public.nm_change_finalists(
  p_action text, p_id uuid, p_details jsonb default '{}'::jsonb
) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  j jsonb;
  chosen uuid;
  item public.nm_opportunities%rowtype;
  stamp timestamptz := clock_timestamp();
  remaining int;
  reaction text;
begin
  insert into public.nm_settings(key, value) values ('journey','{}')
    on conflict (key) do nothing;
  select value into j from public.nm_settings where key='journey' for update;
  chosen := (j->>'chosen_id')::uuid;
  select * into item from public.nm_opportunities where id=p_id for update;
  if not found or item.status in ('rejected','researching') then return 'stale'; end if;
  if j->>'done_at' is not null and p_action <> 'undo_done' then return 'closed'; end if;
  if chosen is not null and p_action not in ('reopen','done','undo_done','check') then
    return 'chosen';
  end if;

  if p_action in ('reopen','done','undo_done') then
    if chosen is distinct from p_id then return 'stale'; end if;
    if p_action='reopen' then
      -- Only restore alternatives archived by this particular choice.
      select greatest(0, 3-count(*)) into remaining from public.nm_opportunities where status='working';
      update public.nm_opportunities set status='working', set_aside_reason=null,
        set_aside_at=null, updated_at=stamp
      where id in (
        select id from public.nm_opportunities
        where status='set_aside' and set_aside_reason='Picked another one'
          and set_aside_at=(j->>'chosen_at')::timestamptz
        order by working_since, id limit remaining
      );
      j := j || jsonb_build_object('chosen_id',null,'chosen_at',null);
    elsif p_action='done' then
      if item.status <> 'working' then return 'stale'; end if;
      j := j || jsonb_build_object('done_at',stamp);
    else
      j := j || jsonb_build_object('done_at',null);
    end if;
  elsif p_action='choose' then
    if item.status <> 'working' or j->>'started_at' is null then return 'stale'; end if;
    update public.nm_opportunities set status='set_aside', set_aside_reason='Picked another one',
      set_aside_at=stamp, updated_at=stamp where status='working' and id<>p_id;
    update public.nm_opportunities set launch_plan=null, set_aside_at=null, set_aside_reason=null,
      updated_at=stamp where id=p_id;
    j := j || jsonb_build_object('chosen_id',p_id,'chosen_at',stamp,
      'finalists_at',coalesce((j->>'finalists_at')::timestamptz,stamp));
    reaction := 'chosen';
  elsif p_action in ('finalist','check') then
    if chosen is not null and chosen <> p_id then return 'chosen'; end if;
    if item.status <> 'ready' and not (p_action='check' and item.status='working') then
      return 'stale';
    end if;
    if item.status <> 'working' and
      (select count(*) from public.nm_opportunities where status='working') >= 3 then
      return 'full';
    end if;
    update public.nm_opportunities set status='working',
      stage=case when p_action='check' then 'commercial_check' when stage='lead' then 'dossier' else stage end,
      commercial_check=case when p_action='check' then commercial_check || jsonb_build_object(
        'started_at',stamp,'finished_at',null,'result',jsonb_build_object('tag',null,'line',''))
        else commercial_check end,
      working_since=case when status='working' then coalesce(working_since,stamp) else stamp end,
      seen_at=coalesce(seen_at,stamp), kept_at=coalesce(kept_at,stamp),
      set_aside_reason=null, set_aside_at=null, new_evidence_note=null, updated_at=stamp where id=p_id;
    if p_action='finalist' then reaction := 'finalist'; end if;
  elsif p_action in ('pass','aside','drop') then
    if (p_action='pass' and (item.status <> 'ready' or item.kept_at is not null))
      or (p_action='drop' and item.status <> 'working') or item.status='set_aside'
      then return 'stale'; end if;
    update public.nm_opportunities set status='set_aside', set_aside_at=stamp, kept_at=null,
      set_aside_reason=p_details->>'reason', seen_at=coalesce(seen_at,stamp), updated_at=stamp,
      commercial_check=case when p_action='drop' then commercial_check || jsonb_build_object(
        'finished_at',stamp,'result',jsonb_build_object('tag','dropped','line',p_details->>'line'))
        else commercial_check end where id=p_id;
    if p_action <> 'drop' then reaction := 'pass'; end if;
  elsif p_action='keep' then
    if item.status <> 'ready' or item.kept_at is not null then return 'stale'; end if;
    update public.nm_opportunities set kept_at=stamp, seen_at=coalesce(seen_at,stamp),
      new_evidence_note=null, updated_at=stamp where id=p_id;
    reaction := 'keep';
  elsif p_action='bring_back' then
    if item.status <> 'set_aside' then return 'stale'; end if;
    update public.nm_opportunities set status='ready', kept_at=null, set_aside_reason=null,
      set_aside_at=null, new_evidence_note=null, updated_at=stamp where id=p_id;
  else
    return 'stale';
  end if;

  if p_action in ('choose','reopen','done','undo_done') then
    update public.nm_settings set value=j, updated_at=stamp where key='journey';
  end if;
  if reaction is not null then
    insert into public.nm_reactions(kind, opportunity_id, reasons, line, day, member_id, interest, concerns)
      values (reaction, p_id, coalesce(p_details->'reasons','[]'::jsonb),
        coalesce(p_details->>'line',''), (p_details->>'day')::int, (p_details->>'member_id')::uuid,
        p_details->>'interest',coalesce(p_details->'concerns','[]'::jsonb));
  end if;
  return 'ok';
end;
$$;
revoke all on function public.nm_change_finalists(text,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.nm_change_finalists(text,uuid,jsonb) to service_role;
