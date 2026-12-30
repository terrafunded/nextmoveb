-- Disposable DB after all migrations. No calls to the actual worker.
begin;
do $test$
declare
  stamp timestamptz:=now();
  today date:=(stamp at time zone 'utc')::date;
  body text;
  j uuid;
  oid uuid;
  plan jsonb:='{"role":"Purchaser","trigger":"Upcoming event","route":"Look for event organizers",
     "test":"Offer one paid trial","signal":"Stop after five declines"}';
  item jsonb;
  invalid jsonb;
  receipt jsonb;
  ranked uuid[];
begin
  select pg_get_functiondef('public.nm_sync_ideas(text,timestamptz,uuid[],numeric,boolean,text,jsonb,uuid)'::regprocedure) into body;
  execute replace(replace(body,'public.nm_sync_ideas(', 'pg_temp.sync_at('),
    'stamp timestamptz := now();', 'stamp timestamptz := current_setting(''test.clock'')::timestamptz;');
  perform set_config('test.clock',today||' 08:55 UTC',true);
  insert into public.nm_profile(id,updated_at,completed_at) values(1,stamp,stamp)
    on conflict(id) do update set updated_at=stamp,completed_at=stamp;
  assert pg_temp.sync_at('new',stamp,'{}',0,true,'digital')->>'queued'='0';
  assert pg_temp.sync_at('new',stamp,'{}',100,true,'digital')->>'queued'='1';
  select id into j from public.nm_claim_worker_job();
  assert j is not null;
  item:=jsonb_build_object('candidate',jsonb_build_object('title','First','industry','Example',
    'mechanism','Service','lead',jsonb_build_object('lane','digital','pitch','Skills',
    'client_pays_for','Delivered work','you_get_paid','Per project','you_would','Trial',
    'first_evidence','The operator accepts quote requests for the service.',
    'sources','[{"title":"Commercial example","url":"https://example.org/service"}]'::jsonb,
    'test_plan',plan)), 'card','{"main_difficulty":"Capacity"}'::jsonb);
  -- Absent or fake evidence, empty tests and unconfirmed prices stay out.
  for invalid in select v from (values
    (item #- '{candidate,lead,sources}'),
    (item #- '{candidate,lead,first_evidence}'),
    (item #- '{candidate,lead,test_plan}'),
    (item #- '{candidate,lead,test_plan,signal}'),
    (jsonb_set(item,'{candidate,lead,first_buyer}','{"test":"Ask"}')),
    (jsonb_set(item,'{candidate,lead,published_terms}','"$500"')),
    (jsonb_set(item,'{candidate,lead,test_plan,role}','" "')),
    (jsonb_set(item,'{candidate,lead,sources,0,url}','"file:///test"'))
  ) as bad(v) loop
    begin
      perform pg_temp.sync_at('new',stamp,'{}',100,true,'digital',jsonb_build_array(invalid),j);
      raise exception 'Accepted an incomplete brief';
    exception when check_violation then null;
    end;
  end loop;
  -- Three different offers, same category, no directory or public price.
  for i in 1..3 loop
    item:=jsonb_set(item,'{candidate,title}',to_jsonb('Title '||i));
    item:=jsonb_set(item,'{candidate,lead,you_would}',to_jsonb('Job '||i));
    receipt:=pg_temp.sync_at('new',stamp,'{}',100,true,'digital',jsonb_build_array(item),j);
    assert receipt->>'accepted'='1' and receipt->>'published'='0';
    assert pg_temp.sync_at('new',stamp,'{}',100,true,'digital',jsonb_build_array(item),j)->>'accepted'='0';
    if i=2 then
      update public.nm_jobs set status='done' where id=j;
      assert pg_temp.sync_at('new',stamp,'{}',100,true,'digital')->>'queued'='1';
      select id into j from public.nm_claim_worker_job();
    end if;
  end loop;
  update public.nm_jobs set status='done' where id=j;
  select array_agg(id) into ranked from public.nm_idea_reserve;
  assert array_length(ranked,1)=3;
  -- A free release with the model offline. No waiting until noon and
  -- no duplicate when the scheduler and heartbeat run at the same time.
  perform set_config('test.clock',today||' 09:00 UTC',true);
  receipt:=pg_temp.sync_at('new',stamp,ranked,0,false,'digital');
  assert receipt->>'published'='3' and receipt->>'state'='complete' and receipt->>'queued'='0';
  assert pg_temp.sync_at('new',stamp,ranked,0,false,'digital')->>'published'='0';
  assert (select count(distinct opportunity_id)=3 and count(distinct lane)=1 from public.nm_idea_reserve where published_on=today);
  assert (select count(*)=3 from public.nm_opportunities where origin='engine' and status='ready'
    and stage='lead' and lead?'test_plan' and not (lead?'first_buyer'));
  select id into oid from public.nm_opportunities limit 1;
  assert public.nm_expand_idea(oid);
  assert not public.nm_expand_idea(oid);
  assert (select count(*)=1 from public.nm_jobs where payload->>'expand'='true');
  assert not has_function_privilege('anon','public.nm_expand_idea(uuid)','EXECUTE');
  assert not has_function_privilege('authenticated','public.nm_expand_idea(uuid)','EXECUTE');
  assert not exists (select from public.nm_usage);
end;
$test$;
rollback;
