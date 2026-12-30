-- Enable this path only on installations with the reserve and delivery receipts.
insert into public.nm_settings(key,value) values('daily_briefs','true') on conflict (key) do nothing;

-- Unpublished work stays out of all member queries. The row survives publication
-- as a receipt, even if the member passes, keeps or investigates the idea.
create table public.nm_idea_reserve (
  id uuid primary key default gen_random_uuid(),
  scope text not null,
  lane text not null check (lane in ('known','digital','contrast')),
  candidate jsonb not null,
  card jsonb not null,
  job_id uuid not null references public.nm_jobs(id),
  verified_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  published_on date,
  opportunity_id uuid unique references public.nm_opportunities(id),
  check ((published_on is null) = (opportunity_id is null)),
  check ((candidate#>>'{lead,lane}'=lane and length(candidate->>'title')>0
    and length(candidate#>>'{lead,you_would}')>0 and length(candidate#>>'{lead,first_evidence}')>0
    and candidate#>>'{lead,sources,0,url}' ~ '^https?://'
    and candidate#>>'{lead,first_buyer,source,url}' ~ '^https?://'
    and length(candidate#>>'{lead,first_buyer,test}')>0 and length(candidate#>>'{lead,first_buyer,signal}')>0
    and length(card->>'main_difficulty')>0) is true)
);
create index nm_reserve_live on public.nm_idea_reserve(scope,expires_at) where published_on is null;
create index nm_reserve_day on public.nm_idea_reserve(published_on) where published_on is not null;
create unique index nm_reserve_title on public.nm_idea_reserve(lower(btrim(candidate->>'title')));
create unique index nm_reserve_work on public.nm_idea_reserve(lower(btrim(candidate#>>'{lead,you_would}')));
create index nm_jobs_supply_night on public.nm_jobs(night) where payload->>'supply'='true';
create index nm_usage_job on public.nm_usage(job_id);
create index nm_ready_engine on public.nm_opportunities(ready_at) where origin='engine';

create table public.nm_delivery_days (
  day date primary key,
  target int not null default 3,
  delivered int not null default 0,
  stock int not null default 0,
  refilling boolean not null default false,
  attempts int not null default 0,
  state text not null default 'pending',
  reason text,
  checked_at timestamptz not null default now(),
  alerted_at timestamptz
);
alter table public.nm_idea_reserve enable row level security;
alter table public.nm_delivery_days enable row level security;
revoke all on public.nm_idea_reserve,public.nm_delivery_days from public,anon,authenticated;
grant select,insert,update,delete on public.nm_idea_reserve,public.nm_delivery_days to service_role;

-- One transaction, shared by the planner, the worker and the pre-digest check.
-- UTC day and delivery window always come from the database clock.
create function public.nm_sync_ideas(p_scope text, p_updated timestamptz, p_rank uuid[],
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
    -- One per lane first. After three hours fill a missing slot with another
    -- approved, distinct role. Never relax a hard rule to hit the count.
    for round_no in 1..(case when hour>=12 then 2 else 1 end) loop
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
  elsif attempts_count>=18 then block_reason:='Daily search attempts used.';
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
    select left(coalesce(result->>'reason',result->>'skipped','No additional verified ideas yet.'),220)
      into last_issue from public.nm_jobs where night=today and payload->>'supply'='true'
      and status in ('done','failed') order by finished_at desc nulls last limit 1;
    insert into public.nm_events(kind,title,body) values ('engine_note','Daily ideas need attention',
      delivered_count||' of '||target_count||' published. '||coalesce(block_reason,last_issue,'Looking for additional verified ideas.'));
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

-- The decision and the request are committed together. A double click, a save
-- while a report is running and a repeated cron cannot buy a second report.
create unique index nm_one_expansion on public.nm_jobs(opportunity_id)
  where kind='dossier' and payload->>'expand'='true' and status in ('queued','running');
create function public.nm_expand_idea(p_id uuid) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.nm_opportunities where id=p_id and origin='engine'
    and stage='lead' and status='ready' and ready_at is not null and lead?'first_buyer' for update)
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

create function public.nm_expand_on_keep() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  perform public.nm_expand_idea(new.id);
  return new;
end;
$$;
revoke all on function public.nm_expand_on_keep() from public,anon,authenticated;
grant execute on function public.nm_expand_on_keep() to service_role;
create trigger nm_keep_brief after update of kept_at on public.nm_opportunities
  for each row when (old.kept_at is null and new.kept_at is not null and new.stage='lead' and new.status='ready')
  execute function public.nm_expand_on_keep();

-- No two billed sessions may start together from racing cron and wakeup requests.
create function public.nm_claim_worker_job() returns setof public.nm_jobs
language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(692783512);
  if exists(select 1 from public.nm_jobs where status='running') then return; end if;
  return query update public.nm_jobs set status='running',started_at=now(),attempts=attempts+1
    where id=(select id from public.nm_jobs where status='queued' and run_after<=now()
      order by run_after,id limit 1 for update skip locked)
    returning *;
end;
$$;
revoke all on function public.nm_claim_worker_job() from public,anon,authenticated;
grant execute on function public.nm_claim_worker_job() to service_role;

-- Upgrade in place. A decision made during generation always wins. Never
-- reset ready_at, the saved flag or the original day of publication.
create function public.nm_finish_expansion(p_id uuid, p_report jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  o public.nm_opportunities%rowtype;
  contact uuid;
  kit jsonb;
begin
  select * into o from public.nm_opportunities where id=p_id for update;
  if not found or o.status<>'ready' or o.stage<>'lead' or o.origin<>'engine'
    or exists(select 1 from public.nm_settings where key='journey' and value->>'done_at' is not null)
    or exists(select 1 from public.nm_settings where key='engine_paused' and value='true') then return false; end if;
  if p_report->>'outcome'='reject' then
    update public.nm_opportunities set new_evidence_note=p_report->>'reason',updated_at=now() where id=p_id;
    return true;
  end if;
  if (p_report->>'outcome'='ready' and p_report#>'{dossier,rules,breaks}'='[]'::jsonb
      and jsonb_array_length(p_report->'questions') between 3 and 6
      and jsonb_array_length(p_report#>'{dossier,sources}')>0) is not true then
    raise exception 'Invalid report'; end if;
  insert into public.nm_questions(opportunity_id,position,text,route,could_rule_out)
    select p_id,n-1,q->>'text',q->>'route',(q->>'could_rule_out')::boolean
      from jsonb_array_elements(p_report->'questions') with ordinality as t(q,n);
  select id into contact from public.nm_questions where opportunity_id=p_id and route in ('operator','commercial')
    order by could_rule_out desc,position limit 1;
  if contact is not null and jsonb_typeof(p_report->'contact_kit')='object' then
    kit:=(p_report->'contact_kit')||jsonb_build_object('question_id',contact);
  end if;
  update public.nm_opportunities set stage='dossier',title=coalesce(nullif(p_report->>'title',''),title),
    mechanism=coalesce(nullif(p_report->>'mechanism',''),mechanism),
    industry=coalesce(nullif(p_report->>'industry',''),industry),
    new_mechanism=case when coalesce(p_report->>'mechanism','')<>'' then (p_report->>'new_mechanism')::boolean else new_mechanism end,
    card=p_report->'card',dossier=p_report->'dossier',contact_kit=kit,new_evidence_note=null,updated_at=now()
    where id=p_id;
  return true;
end;
$$;
revoke all on function public.nm_finish_expansion(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.nm_finish_expansion(uuid,jsonb) to service_role;
notify pgrst, 'reload schema';
