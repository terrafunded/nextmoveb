-- Run only on a disposable workspace with the schema installed.
begin;
do $test$
declare
  id1 uuid := gen_random_uuid();
  id2 uuid := gen_random_uuid();
  id3 uuid := gen_random_uuid();
  id4 uuid := gen_random_uuid();
  details jsonb := '{"interest":"partial","reasons":["Building systems"],"concerns":["Hard to stand out"]}';
begin
  insert into public.nm_opportunities (id,title,status,stage) values
    (id1,'A','ready','dossier'),(id2,'B','ready','dossier'),
    (id3,'C','ready','dossier'),(id4,'D','ready','dossier');
  assert public.nm_change_finalists('keep',id1,details) = 'ok';
  assert public.nm_change_finalists('pass',id1,'{"interest":"pass"}')='stale';
  assert (select count(*) = 1 from public.nm_reactions where opportunity_id=id1);
  assert (select interest='partial' and reasons=details->'reasons' and concerns=details->'concerns'
    from public.nm_reactions where opportunity_id=id1);
  assert (select status='ready' and kept_at is not null from public.nm_opportunities where id=id1);
  begin
    perform public.nm_change_finalists('keep',id2,'{"interest":"partial"}');
    raise exception 'Missing partial reason accepted';
  exception when check_violation then null; end;
  begin
    perform public.nm_change_finalists('pass',id2,'{"interest":"love"}');
    raise exception 'Invalid verdict accepted';
  exception when check_violation then null; end;
  assert (select status='ready' and kept_at is null from public.nm_opportunities where id=id2);
  assert public.nm_change_finalists('keep',id2,'{"interest":"interesting"}')='ok';
  assert public.nm_change_finalists('keep',id3,'{"interest":"love"}')='ok';
  assert public.nm_change_finalists('pass',id4,'{"interest":"pass","reason":"Not a fit"}')='ok';
  assert (select count(distinct interest)=4 from public.nm_reactions);
  assert (select count(*)=0 from public.nm_opportunities where status='working');
  assert (select value->>'started_at' is null from public.nm_settings where key='journey');
end
$test$;
rollback;
