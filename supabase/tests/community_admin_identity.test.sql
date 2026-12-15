begin;
set local search_path=public,extensions;
select plan(22);
insert into auth.users(id,aud,role,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-000000000121','authenticated','authenticated','identity-super@example.invalid','{"user_name":"fake-meta","name":"Fake metadata"}'),
 ('00000000-0000-0000-0000-000000000122','authenticated','authenticated','identity-review@example.invalid','{}'),
 ('00000000-0000-0000-0000-000000000123','authenticated','authenticated','identity-user@example.invalid','{}');
insert into auth.identities(id,user_id,provider_id,provider,identity_data) values
 ('00000000-0000-0000-0000-000000000131','00000000-0000-0000-0000-000000000121','100121','github','{"sub":"100121","user_name":"actual-owner","full_name":"Owner Display","email":"private@example.invalid","provider_token":"private-token"}'),
 ('00000000-0000-0000-0000-000000000132','00000000-0000-0000-0000-000000000122','100122','github','{"sub":"100122","preferred_username":"actual-reviewer","name":"审核人员"}'),
 ('00000000-0000-0000-0000-000000000133','00000000-0000-0000-0000-000000000123','100123','github','{"sub":"100123","user_name":"invalid user name"}');
insert into slf_internal.admin_roles(github_id,role) values('100121','superadmin'),('100122','reviewer');
select ok(not has_function_privilege('anon','public.slf_admin_identity_lookup(text)','EXECUTE'),'anonymous cannot look up identity');
select ok(not has_function_privilege('authenticated','slf_internal.admin_github_label(text)','EXECUTE'),'private metadata helper unavailable');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000121","role":"authenticated","is_anonymous":false}',true);
select is(public.slf_admin_me()->>'github_username','actual-owner','username from provider identity');
select is(public.slf_admin_me()->>'github_display_name','Owner Display','display name from provider identity');
select is(public.slf_admin_me()->>'role','superadmin','numeric ID authorization unchanged');
select ok(not(public.slf_admin_me() ?| array['email','provider_token','identity_data','user_id']),'only display labels exposed');
select is(public.slf_admin_roles()->1->>'github_username','actual-reviewer','role list username fallback');
select is(public.slf_admin_roles()->1->>'github_display_name','审核人员','unicode display name');
select is(public.slf_admin_identity_lookup('100123')->>'github_username',null::text,'invalid login not treated as name');
select is(public.slf_admin_identity_lookup('100123')->>'role',null::text,'ordinary account has no role');
select throws_ok($$select public.slf_admin_identity_lookup('999999')$$,'PT404','GitHub account must sign in first','unregistered account not found');
select throws_ok($$select public.slf_admin_identity_lookup('actual-reviewer')$$,'PT400','Invalid GitHub ID','lookup accepts stable ID only');
select is(public.slf_admin_role_set('100122','admin','test role update')->>'ok','true','role change still works');
select is(public.slf_admin_audit()->0->'actor_identity'->>'github_username','actual-owner','audit actor display label');
select is(public.slf_admin_audit()->0->'target_identity'->>'github_username','actual-reviewer','role target display label');
reset role;
update auth.identities set identity_data=identity_data||'{"user_name":"renamed-owner"}'::jsonb where provider='github' and provider_id='100121';
set local role authenticated;
select is(public.slf_admin_me()->>'github_username','renamed-owner','provider name changes reflected');
select is(public.slf_admin_me()->>'role','superadmin','renaming does not affect authorization');
select is(public.slf_admin_audit()->0->>'actor_github_id','100121','historical actor ID preserved');
select is(public.slf_admin_audit()->0->'actor_identity'->>'github_username','renamed-owner','audit label is current stored name');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000122","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_admin_identity_lookup('100121')$$,'42501','Administrator permission required','admin cannot look up ordinary identities');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000123","role":"authenticated","is_anonymous":false}',true);
select throws_ok($$select public.slf_admin_me()$$,'42501','Administrator permission required','ordinary user cannot read admin identity');
select throws_ok($$select public.slf_admin_identity_lookup('100121')$$,'42501','Administrator permission required','ordinary user cannot look up identity');
reset role;
select * from finish();
rollback;
