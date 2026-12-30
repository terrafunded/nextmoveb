-- Disposable database only. Run after sql/001 through sql/009.
-- Reuse the actual function body on a fixed test clock, without exposing
-- a client-controlled timestamp on the production RPC.
begin;
do $test$
declare
  stamp timestamptz:=now();
  day0 date:=(now() at time zone 'utc')::date;
  body text;
  j uuid;
  oid uuid;
  other_id uuid;
  lane text;
  batch jsonb;
  receipt jsonb;
  ranked uuid[];
  released timestamptz;
  q jsonb:='{"text":"Check","route":"commercial","could_rule_out":true}';
begin
  select pg_get_functiondef('public.nm_sync_ideas(text,timestamptz,uuid[],numeric,boolean,text,jsonb,uuid)'::regprocedure) into body;
  execute replace(replace(body,'public.nm_sync_ideas(', 'pg_temp.sync_at('),
    'stamp timestamptz := now();', 'stamp timestamptz := current_setting(''test.clock'')::timestamptz;');
  perform set_config('test.clock',day0||' 08:55 UTC',true);
  assert not has_table_privilege('anon','public.nm_idea_reserve','SELECT');
  assert not has_function_privilege('authenticated',
    'public.nm_sync_ideas(text,timestamptz,uuid[],numeric,boolean,text,jsonb,uuid)','EXECUTE');
  insert into public.nm_profile(id,updated_at,completed_at) values(1,stamp,stamp)
    on conflict(id) do update set updated_at=stamp,completed_at=stamp;
  insert into public.nm_opportunities(title,status,stage,ready_at)
    select 'Backlog '||n,'ready','dossier',day0-2 from generate_series(1,12) n;
  assert pg_temp.sync_at('new',stamp-interval '1 second','{}',100,true,'known')->>'state'='closed';
  assert pg_temp.sync_at('new',stamp,'{}',100,true,'known')->>'queued'='1';
  assert pg_temp.sync_at('new',stamp,'{}',100,true,'known')->>'queued'='0';
  for i in 1..9 loop
    lane:=(array['known','digital','contrast'])[(i-1)%3 + 1];
    select id into j from public.nm_claim_worker_job();
    assert j is not null;
    assert not exists(select from public.nm_claim_worker_job());
    batch:=jsonb_build_array(jsonb_build_object('candidate',jsonb_build_object(
      'title','Option '||i,'industry','Example','mechanism','Fee',
      'lead',jsonb_build_object('lane',lane,'you_would','Do job '||i,'first_evidence','Fee $50',
        'sources','[{"url":"https://example.org/pay"}]'::jsonb,
        'first_buyer','{"source":{"url":"https://example.org/buyer"},"test":"ask","signal":"trial"}'::jsonb)),
      'card','{"main_difficulty":"Capacity"}'::jsonb));
    receipt:=pg_temp.sync_at('new',stamp,'{}',100,true,lane,batch,j);
    assert receipt->>'accepted'='1' and receipt->>'published'='0' and (receipt->>'stock')::int=i;
    assert pg_temp.sync_at('new',stamp,'{}',100,true,lane,batch,j)->>'accepted'='0';
    update public.nm_jobs set status='done' where id=j;
    receipt:=pg_temp.sync_at('new',stamp,'{}',100,true,(array['known','digital','contrast'])[i%3+1]);
  end loop;
  assert receipt->>'stock'='9' and receipt->>'queued'='0';
  assert not exists(select from public.nm_opportunities where stage='lead');
  select array_agg(id order by candidate->>'title' desc) into ranked from public.nm_idea_reserve;
  perform set_config('test.clock',day0||' 09:01 UTC',true);
  receipt:=pg_temp.sync_at('new',stamp,ranked,0,false,'known');
  assert receipt->>'published'='3' and receipt->>'stock'='6' and receipt->>'state'='complete';
  assert (select count(distinct nm_idea_reserve.lane)=3 and min(candidate->>'title')='Option 7' from public.nm_idea_reserve where published_on=day0);
  assert pg_temp.sync_at('new',stamp,ranked,100,true,'known')->>'queued'='0';
  select id,ready_at into oid,released from public.nm_opportunities where stage='lead' limit 1;
  select id into other_id from public.nm_opportunities where stage='lead' and id<>oid limit 1;
  assert public.nm_change_finalists('keep',oid,'{"interest":"love"}')='ok';
  assert not public.nm_expand_idea(oid);
  assert (select count(*)=1 from public.nm_jobs where payload->>'expand'='true');
  assert public.nm_change_finalists('pass',other_id,'{"interest":"pass"}')='ok';
  assert not public.nm_expand_idea(other_id);
  assert public.nm_finish_expansion(oid,jsonb_build_object('outcome','ready','card','{}'::jsonb,
    'questions',jsonb_build_array(q,q,q),'contact_kit','{}'::jsonb,
    'dossier','{"rules":{"breaks":[]},"sources":[{"url":"https://example.org"}]}'::jsonb));
  assert not public.nm_finish_expansion(oid,'{}');
  assert (select ready_at=released and kept_at is not null and stage='dossier' and contact_kit?'question_id'
      from public.nm_opportunities where id=oid);
  assert (select count(*)=3 from public.nm_questions where opportunity_id=oid);
  assert pg_temp.sync_at('new',stamp,ranked,100,true,'known')->>'published'='0';
  -- Two more mornings with no paid calls. Respect pauses, stale sources and the cap.
  perform set_config('test.clock',(day0+1)||' 09:00 UTC',true);
  insert into public.nm_settings(key,value) values('engine_paused','true') on conflict(key) do update set value='true';
  assert pg_temp.sync_at('new',stamp,ranked,100,true,'known')->>'state'='closed';
  update public.nm_settings set value='false' where key='engine_paused';
  receipt:=pg_temp.sync_at('new',stamp,ranked,0,true,'known');
  assert receipt->>'delivered'='3' and receipt->>'queued'='0' and receipt->>'stock'='3';
  assert (select refilling from public.nm_delivery_days where day=day0+1);
  perform set_config('test.clock',(day0+2)||' 09:00 UTC',true);
  update public.nm_idea_reserve set expires_at=stamp-interval '1 day' where published_on is null and nm_idea_reserve.lane='known';
  receipt:=pg_temp.sync_at('new',stamp,ranked,0,true,'known');
  assert receipt->>'delivered'='2' and receipt->>'state'='filling';
  perform set_config('test.clock',(day0+2)||' 12:00 UTC',true);
  assert pg_temp.sync_at('new',stamp,ranked,0,true,'known')->>'state'='short';
  assert pg_temp.sync_at('new',stamp,ranked,100,true,'known')->>'queued'='1';
  assert (select count(*)=1 from public.nm_events where title='Daily ideas need attention');
  -- A short day gets bounded recovery, still subject to spend. Exhausted
  -- attempts do not disable publication when approved stock is available.
  update public.nm_jobs set status='done' where status='queued';
  insert into public.nm_jobs(kind,night,payload,status)
    select 'scout',day0+2,'{"supply":true}', 'done' from generate_series(1,17);
  assert pg_temp.sync_at('new',stamp,ranked,0,true,'known')->>'queued'='0';
  assert pg_temp.sync_at('new',stamp,ranked,100,true,'known')->>'queued'='1';
  update public.nm_jobs set status='done' where status='queued';
  insert into public.nm_jobs(kind,night,payload,status)
    select 'scout',day0+2,'{"supply":true}', 'done' from generate_series(1,5);
  assert pg_temp.sync_at('new',stamp,ranked,100,true,'known')->>'queued'='0';
  update public.nm_settings set value=jsonb_build_object('started_at',stamp,'finalists_at',stamp) where key='journey';
  assert pg_temp.sync_at('new',stamp,ranked,100,true,'known')->>'state'='closed';
end;
$test$;
rollback;
