-- A real commercial observation is required. The proposed buyer test
-- stands on its own when no second page confirms a route. An existing
-- sourced route keeps the original checks. Do not reinterpret older rows.
alter table public.nm_idea_reserve
  drop constraint nm_idea_reserve_check1,
  add constraint nm_reserve_reviewed_idea check ((
    candidate#>>'{lead,lane}'=lane and length(btrim(candidate->>'title'))>0
    and length(btrim(candidate#>>'{lead,you_would}'))>0
    and length(btrim(candidate#>>'{lead,first_evidence}'))>0
    and candidate#>>'{lead,sources,0,url}' ~ '^https?://'
    and length(btrim(card->>'main_difficulty'))>0
    and ((candidate->'lead')?'first_buyer' or (candidate->'lead')?'test_plan')
    and (not ((candidate->'lead')?'first_buyer') or (
      candidate#>>'{lead,first_buyer,source,url}' ~ '^https?://'
      and length(btrim(candidate#>>'{lead,first_buyer,test}'))>0
      and length(btrim(candidate#>>'{lead,first_buyer,signal}'))>0
    ))
    and (not ((candidate->'lead')?'test_plan') or (
      length(btrim(candidate#>>'{lead,sources,0,title}'))>0
      and length(btrim(candidate#>>'{lead,client_pays_for}'))>0
      and length(btrim(candidate#>>'{lead,you_get_paid}'))>0
      and length(btrim(candidate#>>'{lead,pitch}'))>0
      and length(btrim(candidate#>>'{lead,test_plan,role}'))>0
      and length(btrim(candidate#>>'{lead,test_plan,trigger}'))>0
      and length(btrim(candidate#>>'{lead,test_plan,route}'))>0
      and length(btrim(candidate#>>'{lead,test_plan,test}'))>0
      and length(btrim(candidate#>>'{lead,test_plan,signal}'))>0
    ))
    and (not ((candidate->'lead')?'published_terms') or candidate#>>'{lead,price_check}'='matched')
  ) is true);

-- Both brief types still need a full, independent investigation on save.
create or replace function public.nm_expand_idea(p_id uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.nm_opportunities where id=p_id and origin='engine'
    and stage='lead' and status='ready' and ready_at is not null and
      (lead?'first_buyer' or jsonb_typeof(lead->'test_plan')='object') for update)
    or exists(select 1 from public.nm_settings where key='journey' and value->>'done_at' is not null)
    or exists(select 1 from public.nm_jobs where opportunity_id=p_id and payload->>'expand'='true'
      and (result->>'outcome'='reject' or status in ('running','queued') or
        (status='failed' and created_at>now()-interval '6 hours'))) then return false; end if;
  insert into public.nm_jobs(kind,night,opportunity_id,payload,run_after)
    values('dossier',(now() at time zone 'utc')::date,p_id,'{"expand":true}',now()-interval '1 day')
    on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.nm_expand_idea(uuid) from public,anon,authenticated;
grant execute on function public.nm_expand_idea(uuid) to service_role;

create or replace function public.nm_sync_ideas(p_scope text, p_updated timestamptz, p_rank uuid[],
  p_cap numeric, p_can_search boolean, p_lane text, p_batch jsonb default '[]', p_job uuid default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  stamp timestamptz := now();
  utc timestamp := stamp at time zone 'utc';
  today date := utc::date;
  hour int := extract(hour from utc);
  target_count int;
  delivered_count int;
  prior int;
  queued int := 0;
  accepted int := 0;
  active boolean;
  filling boolean;
  stock_count int;
  attempts_count int;
  round_no int;
  day_open numeric;
  spent numeric;
  supply_cost numeric;
  daily_cap numeric;
  j jsonb;
  c jsonb;
  item public.nm_idea_reserve%rowtype;
  offered text[];
  oid uuid;
  block_reason text;
  last_issue text;
  outcome text;
  already_alerted timestamptz;
begin
  perform pg_advisory_xact_lock(692783511);
  select value into j from public.nm_settings where key='journey' for share;
  if not exists (select 1 from public.nm_settings where key='daily_briefs' and value='true')
    or exists (select 1 from public.nm_settings where key='engine_paused' and value='true')
    or j->>'done_at' is not null or j->>'chosen_id' is not null or j->>'finalists_at' is not null
    or (j->>'started_at' is not null and stamp >= (j->>'started_at')::timestamptz +
        least(50,greatest(30,coalesce((j->>'explore_days')::int,30))) * interval '1 day')
    or not exists (select 1 from public.nm_profile where id=1 and completed_at is not null
                  and updated_at=p_updated for share) then
    return jsonb_build_object('queued',0,'state','closed');
  end if;
  select least(3,greatest(0,coalesce((select (value#>>'{}')::int from public.nm_settings
    where key='dossiers_per_night'),3))) into target_count;
  if target_count = 0 then return jsonb_build_object('queued',0,'state','disabled'); end if;

  -- Never release a stale brief after a profile or exclusion change.
  delete from public.nm_idea_reserve where published_on is null and (expires_at<=stamp or scope<>p_scope);
  select count(*) into stock_count from public.nm_idea_reserve where published_on is null and scope=p_scope;
  if p_job is not null and exists (select 1 from public.nm_jobs where id=p_job and kind='scout'
    and payload->>'supply'='true' and payload->>'scope'=p_scope and status='running') then
    for c in select value from jsonb_array_elements(p_batch) limit 2 loop
      exit when stock_count>=9;
      if exists(select 1 from public.nm_opportunities o where
        lower(btrim(o.title))=lower(btrim(c#>>'{candidate,title}')) or
        lower(btrim(o.lead->>'you_would'))=lower(btrim(c#>>'{candidate,lead,you_would}'))) then continue; end if;
      insert into public.nm_idea_reserve(scope,lane,candidate,card,job_id)
        select p_scope,c#>>'{candidate,lead,lane}',c->'candidate',c->'card',p_job
        on conflict do nothing;
      if found then stock_count:=stock_count+1; accepted:=accepted+1; end if;
    end loop;
  end if;

  -- Reactions, backlog and later dossier upgrades never open a second slot.
  select count(*),coalesce(array_agg(coalesce(lead->>'lane','')),array[]::text[])
    into delivered_count,offered from public.nm_opportunities
    where origin='engine' and ready_at>=today::timestamp at time zone 'utc'
      and ready_at<(today+1)::timestamp at time zone 'utc';
  prior:=delivered_count;
  if hour>=9 and delivered_count<target_count then
    -- Prefer variety, then use any other distinct reviewed work now.
    -- A missing category never delays the morning delivery.
    for round_no in 1..2 loop
      for item in select * from public.nm_idea_reserve
        where published_on is null and scope=p_scope and expires_at>stamp
        and (id=any(p_rank) or job_id=p_job)
        order by array_position(p_rank,id),verified_at for update loop
        exit when delivered_count>=target_count;
        if round_no=1 and item.lane=any(offered) then continue; end if;
        c:=item.candidate;
        if exists(select 1 from public.nm_opportunities o where lower(btrim(o.title))=lower(btrim(c->>'title'))
          or lower(btrim(o.lead->>'you_would'))=lower(btrim(c#>>'{lead,you_would}'))) then
          delete from public.nm_idea_reserve where id=item.id;
          stock_count:=stock_count-1;
          continue;
        end if;
        insert into public.nm_opportunities(title,industry,mechanism,new_mechanism,origin,status,stage,lead,card,ready_at)
          values(c->>'title',c->>'industry',c->>'mechanism',coalesce((c->>'new_mechanism')::boolean,false),
            'engine','ready','lead',c->'lead',item.card,stamp) returning id into oid;
        update public.nm_idea_reserve set published_on=today,opportunity_id=oid where id=item.id;
        delivered_count:=delivered_count+1;
        offered:=array_append(offered,item.lane);
        stock_count:=stock_count-1;
      end loop;
    end loop;
  end if;

  select refilling,alerted_at into filling,already_alerted from public.nm_delivery_days
    order by day desc limit 1;
  if not exists(select 1 from public.nm_delivery_days where day=today) then already_alerted:=null; end if;
  filling:=stock_count<9 and (stock_count<6 or coalesce(filling,false) or (hour>=9 and delivered_count<target_count));
  select count(*), coalesce(bool_or(status in ('queued','running')),false)
    into attempts_count,active from public.nm_jobs where night=today and payload->>'supply'='true';
  select coalesce(sum(cost_usd),0),coalesce(sum(cost_usd) filter (where created_at<today::timestamp at time zone 'utc'),0)
    into spent,day_open from public.nm_usage where created_at>=date_trunc('month',utc) at time zone 'utc';
  select coalesce(sum(u.cost_usd),0) into supply_cost from public.nm_usage u
    join public.nm_jobs s on s.id=u.job_id where u.created_at>=today::timestamp at time zone 'utc' and s.payload->>'supply'='true';
  -- Smooth discovery over the remaining UTC days. Unused dollars roll over.
  daily_cap:=least(p_cap*0.08, greatest(0,p_cap-day_open)*0.78 /
    ((date_trunc('month',utc)+interval '1 month')::date-today));
  if not p_can_search then block_reason:='Research is disconnected.';
  elsif spent+0.40>p_cap then block_reason:='Monthly limit. Saved ideas can still be delivered.';
  elsif supply_cost+0.15>daily_cap then block_reason:='Discovery allowance used for today.';
  -- The regular fill can stop at 18. Allow a bounded recovery only if
  -- today or the next morning is short. Both spending checks above still
  -- apply. Leave the last recovery attempts for the actual delivery window.
  elsif attempts_count>=24 then block_reason:='Daily search attempts used. The next check is at 00:00 UTC.';
  elsif attempts_count>=18 and stock_count>=target_count and (hour<9 or delivered_count>=target_count)
    then block_reason:='Next release covered. Regular refills resume at 00:00 UTC.';
  elsif attempts_count>=21 and hour<9 then block_reason:='Additional recovery available at 09:00 UTC.';
  elsif attempts_count>=18 and (
      select count(*)=3 and bool_and(status='failed') from (
        select status from public.nm_jobs where night=today and payload->>'supply'='true'
          and status in ('failed','done') order by created_at desc limit 3
      ) recent
    ) then block_reason:='Repeated worker errors. New searches resume at 00:00 UTC.';
  end if;
  if filling and not active and block_reason is null and p_lane in ('known','digital','contrast') then
    insert into public.nm_jobs(kind,night,payload) values ('scout',today,
      jsonb_build_object('supply',true,'scope',p_scope,'lane',p_lane,'turn',attempts_count+1));
    queued:=1;
    attempts_count:=attempts_count+1;
  end if;
  if hour<9 then outcome:='scheduled';
  elsif delivered_count>=target_count then outcome:='complete';
  elsif hour>=12 then outcome:='short';
  else outcome:='filling'; end if;
  if outcome='short' and already_alerted is null then
    select left(coalesce(result->>'reason',result->>'skipped','No additional reviewed ideas yet.'),220)
      into last_issue from public.nm_jobs where night=today and payload->>'supply'='true'
      and status in ('done','failed') order by finished_at desc nulls last limit 1;
    insert into public.nm_events(kind,title,body) values ('engine_note','Daily ideas need attention',
      delivered_count||' of '||target_count||' published. '||coalesce(block_reason,last_issue,'Looking for additional reviewed ideas.')||
        ' Automatic delivery is checked again within five minutes.');
    already_alerted:=stamp;
  end if;
  insert into public.nm_delivery_days(day,target,delivered,stock,refilling,attempts,state,reason,checked_at,alerted_at)
    values(today,target_count,delivered_count,stock_count,filling,attempts_count,outcome,
      case when filling then block_reason end,stamp,already_alerted)
    on conflict(day) do update set target=excluded.target,delivered=excluded.delivered,stock=excluded.stock,
      refilling=excluded.refilling,attempts=excluded.attempts,state=excluded.state,reason=excluded.reason,
      checked_at=excluded.checked_at,alerted_at=excluded.alerted_at;
  return jsonb_build_object('queued',queued,'accepted',accepted,'published',delivered_count-prior,
    'delivered',delivered_count,'stock',stock_count,'state',outcome,'reason',block_reason,'allowance',daily_cap);
end;
$$;
revoke all on function public.nm_sync_ideas(text,timestamptz,uuid[],numeric,boolean,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.nm_sync_ideas(text,timestamptz,uuid[],numeric,boolean,text,jsonb,uuid) to service_role;


notify pgrst, 'reload schema';
