-- Run only in a disposable database initialized with the application schema.
begin;
do $test$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  m uuid := gen_random_uuid();
  meta jsonb := jsonb_build_object('member_id',m,'day',1,'line','Something learned','reason','Test');
begin
  insert into public.nm_members(id,name) values(m,'Test');
  insert into public.nm_settings(key,value) values('journey',jsonb_build_object('started_at',now()));
  insert into public.nm_opportunities(id,title,status,stage)
    values(a,'A','ready','dossier'),(b,'B','ready','dossier'),(c,'C','ready','dossier'),(d,'D','ready','dossier');
  assert public.nm_change_finalists('pass',a,meta)='ok';
  assert public.nm_change_finalists('bring_back',a)='ok';
  assert public.nm_change_finalists('keep',a,meta)='ok';
  assert public.nm_change_finalists('pass',a,meta)='stale';
  assert public.nm_change_finalists('finalist',a,meta)='ok';
  assert public.nm_change_finalists('finalist',b,meta)='ok';
  assert public.nm_change_finalists('finalist',c,meta)='ok';
  assert public.nm_change_finalists('keep',d,meta)='ok';
  assert public.nm_change_finalists('finalist',d,meta)='full';
  assert public.nm_change_finalists('check',d)='full';
  assert public.nm_change_finalists('choose',a,meta)='ok';
  assert public.nm_change_finalists('choose',b,meta)='chosen';
  assert public.nm_change_finalists('check',a)='ok';
  assert public.nm_change_finalists('drop',a,meta)='chosen';
  assert public.nm_change_finalists('aside',a,meta)='chosen';
  assert public.nm_change_finalists('pass',a,meta)='chosen';
  assert public.nm_change_finalists('bring_back',b)='chosen';
  assert public.nm_change_finalists('finalist',d,meta)='chosen';
  assert public.nm_change_finalists('check',d)='chosen';
  assert (select count(*)=1 from public.nm_opportunities where status='working');
  assert (select count(*)=1 from public.nm_reactions where kind='chosen');
  assert public.nm_change_finalists('done',b)='stale';
  assert public.nm_change_finalists('done',a)='ok';
  assert public.nm_change_finalists('reopen',a)='closed';
  assert public.nm_change_finalists('undo_done',a)='ok';
  assert public.nm_change_finalists('reopen',a)='ok';
  assert (select count(*)=3 from public.nm_opportunities where status='working' and id in (a,b,c));
  assert public.nm_change_finalists('finalist',d,meta)='full';
  assert public.nm_change_finalists('drop',a,meta)='ok';
  assert public.nm_change_finalists('choose',a,meta)='stale';
  assert public.nm_change_finalists('check',d)='ok';
  assert public.nm_change_finalists('choose',b,meta)='ok';
  assert public.nm_change_finalists('reopen',b)='ok';
  assert (select status='set_aside' from public.nm_opportunities where id=a);
  assert (select count(*)=3 from public.nm_opportunities where status='working');
end
$test$;
rollback;
