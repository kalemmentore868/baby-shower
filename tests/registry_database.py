"""Integration checks against a disposable PostgreSQL database (never production)."""
import concurrent.futures, json, os, subprocess, threading, uuid
DATABASE=os.environ.get('REGISTRY_TEST_DATABASE','postgresql://registry_test@127.0.0.1:55439/postgres')
def sql(query,ok=True):
 p=subprocess.run(['psql',DATABASE,'-XAt','-v','ON_ERROR_STOP=1','-c',query],capture_output=True,text=True)
 if ok and p.returncode: raise AssertionError(p.stderr)
 if not ok and p.returncode==0: raise AssertionError('Forbidden operation succeeded: '+query)
 return p.stdout.strip()
def claim(gift,request,qty=1,name='Local test guest'):
 return f"set role anon; select public.reserve_registry_gift('{gift}','{request}','{name}',{qty},null);"
gifts=json.loads(sql('select json_agg(t) from public.get_registry_gifts() t;'))
assert len(gifts)==10
assert 'guest_name' not in gifts[0] and 'phone' not in gifts[0]
gift=gifts[0]['id'];request=str(uuid.uuid4())
result=sql(claim(gift,request))
assert '"ok": true' in result
assert '"ok": true' in sql(claim(gift,request))
assert sql(f"select count(*) from public.registry_reservations where id='{request}';")=='1'
sql(claim(gift,str(uuid.uuid4())),ok=False)
sql(claim(gift,request,name='Another guest'),ok=False)
for query in [
 'select * from public.registry_reservations;',
 'select * from public.registry_gifts;',
 "insert into public.registry_reservations(id,gift_id,guest_name,quantity) values(gen_random_uuid(),'"+gift+"','test',1);",
 "update public.registry_reservations set status='cancelled';",
 'delete from public.registry_reservations;',
]:sql('set role anon; '+query,ok=False)
sql('set role authenticated; select public.get_registry_gifts();',ok=False)
sql(claim(gifts[1]['id'],str(uuid.uuid4()),qty=0),ok=False)
sql(claim(gifts[1]['id'],str(uuid.uuid4()),name='   '),ok=False)
# The two sessions start together and contend for the same final unit.
gift=next(g['id'] for g in gifts if g['name']=='Diaper bag')
barrier=threading.Barrier(6)
def concurrent_claim(_):
 barrier.wait()
 p=subprocess.run(['psql',DATABASE,'-XAt','-v','ON_ERROR_STOP=1','-c',claim(gift,str(uuid.uuid4()))],capture_output=True,text=True)
 return p.returncode==0
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool: outcomes=list(pool.map(concurrent_claim,range(6)))
assert sum(outcomes)==1,outcomes
assert sql(f"select sum(quantity) from public.registry_reservations where gift_id='{gift}';")=='1'
assert sql(f"select remaining from public.get_registry_gifts() where id='{gift}';")=='0'
sql(f"update public.registry_reservations set status='cancelled' where gift_id='{gift}';")
assert sql(f"select remaining from public.get_registry_gifts() where id='{gift}';")=='1'
print('PASS: public catalog, private guest details, restricted writes, validation, idempotent retry, six simultaneous claims, and cancellation restoring availability.')
