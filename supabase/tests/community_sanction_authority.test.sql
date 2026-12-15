begin;
set local search_path=public,extensions;
select plan(13);
insert into auth.users(id,aud,role,email) values
 ('00000000-0000-0000-0000-000000000181','authenticated','authenticated','audit-super1@example.invalid'),
 ('00000000-0000-0000-0000-000000000182','authenticated','authenticated','audit-super2@example.invalid'),
 ('00000000-0000-0000-0000-000000000183','authenticated','authenticated','audit-admin@example.invalid'),
 ('00000000-0000-0000-0000-000000000184','authenticated','authenticated','audit-owner@example.invalid');
insert into auth.identities(id,user_id,provider_id,provider,identity_data) values
 ('00000000-0000-0000-0000-000000000191','00000000-0000-0000-0000-000000000181','100181','github','{"sub":"100181","user_name":"audit-super1"}'),
 ('00000000-0000-0000-0000-000000000192','00000000-0000-0000-0000-000000000182','100182','github','{"sub":"100182","user_name":"audit-super2"}'),
 ('00000000-0000-0000-0000-000000000193','00000000-0000-0000-0000-000000000183','100183','github','{"sub":"100183","user_name":"audit-admin"}'),
 ('00000000-0000-0000-0000-000000000194','00000000-0000-0000-0000-000000000184','100184','github','{"sub":"100184","user_name":"audit-owner"}');
insert into slf_internal.admin_roles(github_id,role) values('100181','superadmin'),('100182','superadmin'),('100183','admin');
select ok(not has_function_privilege('authenticated','slf_internal.capture_sanction_issuer_role()','EXECUTE'),'issuer role cannot be assigned by users');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000181","role":"authenticated","is_anonymous":false}',true);
select set_config('test.audit_s',public.slf_admin_sanction_issue(null,'100184','report',7,'super decision')->>'sanction_id',true);
reset role;
select is((select issued_role from slf_internal.sanctions where sanction_id=current_setting('test.audit_s')::uuid),'superadmin','issuer authority snapshotted');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000182","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_role_set('100181','admin','test demotion')->>'ok','true','second super demotes first super');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000184","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_my_appeal(current_setting('test.audit_s')::uuid,'appeal')->>'ok','true','subject retains appeal');
reset role;
select set_config('test.audit_a',(select appeal_id::text from slf_internal.sanction_appeals where sanction_id=current_setting('test.audit_s')::uuid),true);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000183","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_admin_sanction_lift(current_setting('test.audit_s')::uuid,'bad')$$,'42501','Superadministrator required','admin cannot lift historical super decision');
select throws_ok($$select public.slf_admin_appeal_decide(current_setting('test.audit_a')::uuid,true,'bad')$$,'42501','Superadministrator required','admin cannot accept appeal of historical super decision');
select throws_ok($$select public.slf_admin_appeal_decide(current_setting('test.audit_a')::uuid,false,'bad')$$,'42501','Superadministrator required','admin cannot reject appeal of historical super decision');
select ok(not exists(select 1 from jsonb_array_elements(public.slf_admin_appeals()) a where a->>'appeal_id'=current_setting('test.audit_a') and (a->>'can_accept'='true' or a->>'can_independent_review'='true')),'admin UI cannot advertise unauthorized actions');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000182","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_role_set('100181','remove','test removal')->>'ok','true','issuer removed');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000183","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_admin_sanction_lift(current_setting('test.audit_s')::uuid,'bad')$$,'42501','Superadministrator required','admin cannot lift after issuer removed');
select set_config('test.audit_admin_s',public.slf_admin_sanction_issue(null,'100184','link',1,'admin decision')->>'sanction_id',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000182","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_role_set('100183','reviewer','test demotion')->>'ok','true','admin becomes reviewer');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000183","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_admin_sanction_lift(current_setting('test.audit_admin_s')::uuid,'bad')$$,'42501','Reviewer cannot review this sanction','demoted reviewer cannot lift former admin decision');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000182","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_appeal_decide(current_setting('test.audit_a')::uuid,true,'super review')->>'ok','true','authorized super can accept appeal');
reset role;
select * from finish();
rollback;
