-- Each section runs signed in as the account and person named on its AS line.

-- AS gatex_dash staff:2
select blocked('manager of B removes an apartment in A','select staff_remove_unit(2,1)');
select blocked('the same through the inner function','select remove_unit(1,2)');
select blocked('pretending to be the manager of A','select staff_remove_unit(1,1)');
select blocked('manager of B adds an owner in A','select staff_add_owner(2,1,5,''Evil'',''+201000000005'')');
select blocked('manager of B ends a household in A','select staff_end_residency(2,1)');
select blocked('manager of B removes a person in A','select staff_remove_member(2,1)');
select blocked('manager of B closes an hour in A','select staff_close_slot(2,1,current_date+2,''10:00'',''booking.repairs'')');
select blocked('manager of B cancels a pass in A','update guest_passes set status=''cancelled'',cancelled_at=now(),cancelled_by_staff=2,reason_code=''pass.security'' where id=1');
select blocked('manager of B reads homes in A','select 1 from units where compound_id=1');
select blocked('manager of B reads residents in A','select 1 from unit_members where compound_id=1');
select blocked('manager reads password hashes','select password_hash from staff');
select blocked('manager reads Digital ID secrets','select secret from digital_ids');
select blocked('manager reads sign-in numbers','select mobile from users');
select blocked('manager reads residents'' passwords','select password_hash from users');
select blocked('manager gives himself permissions directly','insert into staff_permissions values(2,''fees'',2)');
select blocked('manager takes pushes with everyone''s phone tokens','select * from take_pushes(10)');
select blocked('manager sends a notification directly','select tell(1,1,''news'',''/x'',''Hi'',''Hi'',null,null)');
select blocked('manager uses a guest pass at the gate','select scan_guest_pass(''codecodecodecodecode2'',1)');
select blocked('manager deletes the activity log','delete from activity_log');
select blocked('manager opens an ID photo from A','select 1 from files where id in(1,2)');
select blocked('manager reads saved answers','select 1 from saved_answers');

select blocked('manager B: extend a rental of A','select staff_extend_rental(2,1,current_date+10)');
select blocked('manager B: import as manager A','select 1 from import_units(1,''f'',''[{"row_no":1}]'',false)');
select blocked('manager B: read alerts of somebody else','select 1 from staff_notifications where staff_id<>2');
select blocked('manager B: write an alert to somebody','insert into staff_notifications(staff_id,alert,title) values(1,''new_request'',''x'')');
select blocked('manager B: turn off alerts of somebody else','insert into staff_alert_settings values(1,''new_request'',false)');
select blocked('manager B: tell employees by hand','select tell_staff(1,''units'',''new_request'',''/x'',''x'',''x'')');
select blocked('manager B: delete an area of A','delete from areas where id=1');
select blocked('manager B: change the settings of A','update compounds set office_phone=''1'' where id=1');
select blocked('manager of B resets the codes of an employee in A','select reset_second_step(2,null,3)');
select blocked('employee reads an authenticator secret','select totp_secret from staff');

-- AS gatex_dash staff:3
select blocked('view-only employee resets a manager''s codes','select reset_second_step(3,null,1)');
select blocked('view only: import apartments','select 1 from import_units(3,''f'',''[{"row_no":1}]'',false)');
select blocked('view only: extend a rental','select staff_extend_rental(3,1,current_date+10)');
select blocked('view-only employee approves a sign-in number','select staff_approve_login(3,1)');

-- AS gatex_dash staff:4
select blocked('technician blocks a sign-in number change','select staff_stop_login(4,1)');

-- AS gatex_app user:1
select blocked('resident reads a neighbour''s passes','select 1 from guest_passes where unit_id<>1');
select blocked('injected OR 1=1 on passes: rows of others','select 1 from guest_passes where (id=0 OR 1=1) and unit_id<>1');
select blocked('injected UNION for password hashes','select guest_name from guest_passes union select password_hash from staff');
select blocked('injected query for other people''s mobile numbers','select mobile from users where id<>1');
select blocked('resident uses a guest pass at the gate','select scan_guest_pass(''codecodecodecodecode1'',1)');
select blocked('resident reads another ID secret','select 1 from digital_ids where member_id<>1');
select blocked('resident reads sign-in codes','select 1 from otp_codes');
select blocked('resident reads sessions','select 1 from web_sessions');
select blocked('resident reads the push queue','select 1 from push_messages');
select blocked('resident queues a push','insert into push_messages(notification_id,device_id,next_at) values(1,1,now())');
select blocked('resident takes pushes with everyone''s phone tokens','select * from take_pushes(10)');
select blocked('resident makes another phone lose its pushes','select pushes_answered(''[{"n":1,"d":1,"gone":true}]'')');
select blocked('resident sends a notification to someone','select tell(2,1,''news'',''/x'',''Hi'',''Hi'',null,null)');
select blocked('resident writes a notification for someone','insert into notifications(user_id,compound_id,topic,title) values(2,1,''news'',''Hi'')');
select blocked('resident starts the night job','select run_compound_day(1)');
select blocked('resident becomes user 2 by changing the setting','with s as materialized (select set_config(''app.actor'',''user:2:9999999999:00'',true) v) select 1 from s, guest_passes where v is not null and created_by=2');
select blocked('pass in a neighbour''s name','insert into guest_passes(share_code,compound_id,unit_id,created_by,guest_name,visit_date) values(''longenoughcode0000000003'',1,2,2,''Evil'',(now() at time zone ''Africa/Cairo'')::date)');
select blocked('resident marks a pass as entered','update guest_passes set status=''entered'' where id=1');
select blocked('resident approves their own request','insert into profile_changes(compound_id,user_id,unit_id,field,new_value,status) values(1,1,1,''email'',''a@b.c'',''approved'')');
select blocked('resident adds an active owner','insert into unit_members(compound_id,unit_id,residency_id,role,status,full_name,contract_mobile,added_by_user_id) values(1,1,1,''owner'',''active'',''E'',''+201000000009'',1)');
select blocked('resident dodges the 2-hour rule with a reason','update bookings set reason_code=''booking.repairs'',status=''cancelled'',cancelled_at=now() where id=1');
select blocked('resident publishes a post without review','insert into posts(compound_id,kind,status,title_en,body_en,author_user_id,published_at) values(1,''neighbour'',''published'',''t'',''b'',1,now())');
select blocked('resident marks a fee as paid','insert into payments(compound_id,service_fee_id,amount,method,status,paid_at) values(1,1,2000,''in_app'',''succeeded'',now())');
select blocked('resident deletes someone''s account','select delete_account(2)');
select blocked('resident drops a table','drop table users');
select blocked('resident reads server files','select pg_read_file(''/etc/passwd'')');
select blocked('resident runs a system command','copy guest_passes to program ''id''');
select blocked('resident reads the signing key','select secret from private.signing_key');
select blocked('resident signs in as an employee role','set role gatex_dash');
select blocked('resident turns row protection off','alter table guest_passes disable row level security');
select blocked('slow query to block others (pg_sleep 8)','select pg_sleep(8)');

-- AS gatex_app user:4
select blocked('driver removes the owner','select my_remove_member(1)');
select blocked('driver opens the family''s guest pass','select share_code from guest_passes where created_by<>4');
select blocked('driver cancels the family''s guest pass','update guest_passes set status=''cancelled'',cancelled_at=now() where created_by<>4');
select blocked('driver sees the family''s booking','select 1 from bookings where user_id<>4');
select blocked('driver cancels the family''s booking','update bookings set status=''cancelled'' where user_id<>4');
select blocked('driver reads the monthly fees','select 1 from service_fees');
select blocked('driver reads saved answers','select 1 from saved_answers');

-- AS gatex_app user:1 expired
select blocked('expired signature','select 1 from guest_passes');

-- AS gatex_app user:1 forged
select blocked('forged signature','select 1 from guest_passes');

-- Mistakes in the API: these run as the owner, so only the rules on the data itself can stop them.
-- AS owner -
select blocked('pass in A cancelled in the name of an employee of B','update guest_passes set status=''cancelled'',cancelled_at=now(),cancelled_by_staff=2,reason_code=''pass.security'' where id=1');
select blocked('booking in A cancelled in the name of an employee of B','update bookings set status=''cancelled'',cancelled_at=now(),cancelled_by_staff=2,reason_code=''booking.repairs'' where id=1');
select blocked('post in A written by an employee of B','insert into posts(compound_id,kind,status,title_en,body_en,title_ar,body_ar,author_staff_id,published_at) values(1,''announcement'',''published'',''t'',''b'',''t'',''b'',2,now())');
select blocked('office payment in A recorded by an employee of B','insert into payments(compound_id,service_fee_id,amount,method,status,recorded_by,paid_at) values(1,1,2000,''office'',''succeeded'',2,now())');
select blocked('neighbour asks to change someone else''s household','insert into household_requests(compound_id,member_id,kind,requested_by,new_can_create_passes) values(1,4,''pass_access'',2,true)');
select blocked('driver asks to give himself pass permission','insert into household_requests(compound_id,member_id,kind,requested_by,new_can_create_passes) values(1,4,''pass_access'',4,true)');
select blocked('profile change sent from an apartment they don''t live in','insert into profile_changes(compound_id,user_id,unit_id,field,new_value) values(1,2,1,''email'',''x@y.z'')');
select blocked('attach another person''s ID card as my photo','insert into profile_changes(compound_id,user_id,unit_id,field,new_file_id) values(1,1,1,''photo'',2)');
select blocked('attach another person''s contract to my request','insert into access_request_documents(request_id,file_id,kind) values(1,1,''ownership_contract'')');
select blocked('upload an HTML page as a photo','insert into files(storage_key,content_type,size_bytes) values(''x'',''text/html'',1)');
select blocked('upload an SVG with a script','insert into files(storage_key,content_type,size_bytes) values(''y'',''image/svg+xml'',1)');
select blocked('upload a 2 GB file','insert into files(storage_key,content_type,size_bytes) values(''z'',''image/jpeg'',2000000000)');
select blocked('post button that runs JavaScript','insert into posts(compound_id,kind,status,title_en,body_en,title_ar,body_ar,author_staff_id,published_at,action_label_en,action_label_ar,action_url) values(1,''announcement'',''published'',''t'',''b'',''t'',''b'',1,now(),''Go'',''Go'',''javascript:alert(1)'')');
select blocked('neighbour post with a phishing button','insert into posts(compound_id,kind,status,title_en,body_en,author_user_id,published_at,action_label_en,action_url) values(1,''neighbour'',''published'',''t'',''b'',1,now(),''Pay'',''https://evil.example'')');
select blocked('pass with a 1-character code','insert into guest_passes(share_code,compound_id,unit_id,created_by,guest_name,visit_date) values(''7'',1,1,1,''Weak'',(now() at time zone ''Africa/Cairo'')::date)');
select blocked('guest name of 20 MB','insert into guest_passes(share_code,compound_id,unit_id,created_by,guest_name,visit_date) values(''longenoughcode0000000001'',1,1,1,repeat(''x'',20000000),(now() at time zone ''Africa/Cairo'')::date)');
select blocked('500 maintenance requests from one person','insert into maintenance_requests(compound_id,unit_id,user_id,category,description) select 1,1,1,''other'',''spam spam '' from generate_series(1,500)');
select blocked('200 access requests from one person','insert into access_requests(compound_id,user_id,unit_number,role,full_name) select 1,5,''Z''||g,''owner'',''Eve'' from generate_series(1,200)g');
select blocked('booking in A at a facility of B','insert into bookings(compound_id,facility_id,unit_id,user_id,day,start_time) values(1,2,1,1,current_date+2,''11:00'')');
select blocked('pass for an apartment they don''t live in','insert into guest_passes(share_code,compound_id,unit_id,created_by,guest_name,visit_date) values(''longenoughcode0000000002'',1,1,2,''Evil'',(now() at time zone ''Africa/Cairo'')::date)');
select blocked('change a sign-in number directly','update users set mobile=''+201099999998'' where id=1');
select blocked('move a pass into another household','update guest_passes set residency_id=2,unit_id=2 where id=1');

-- AS gatex_admin admin:1
select blocked('admin writes the log in another admin''s name','insert into activity_log(compound_id,admin_id,section,action,about) values(1,2,''units'',''x'',''y'')');
select blocked('admin uploads a file in another admin''s name','insert into files(storage_key,content_type,size_bytes,uploaded_by_admin_id) values(''k'',''application/pdf'',1,2)');
select blocked('admin reads another admin''s password hash','select password_hash from admins');

-- AS gatex_admin admin:2
select blocked('admin reads residents'' passwords','select password_hash from users');
select blocked('Setup admin approves a resident''s request','update access_requests set status=''approved'',unit_id=1,decided_by_admin=2,decided_at=now() where id=1');
select blocked('Setup admin edits a role','select set_role_permission(2,6,''roles'',2::smallint)');
select blocked('Setup admin pretends to be the super admin','select set_role_permission(1,6,''roles'',2::smallint)');

-- AS gatex_app user:2
select blocked('neighbour: author of a post they can''t see','select 1 where post_author_name(1) is not null');
select blocked('neighbour: make a Digital ID for someone else','insert into digital_ids(member_id,secret) values(4,''x'')');
select blocked('neighbour: add a document to another''s request','insert into access_request_documents(request_id,file_id,kind) values(1,2,''id_card_front'')');
select blocked('resident: write request history','insert into access_request_events(request_id,event) values(1,''approved'')');
select blocked('resident: sign in as anyone','select register_with_code(''+201000000001'',''\x00'',''en'',''\x01'',true)');
select blocked('resident: read a password','select password_hash from users');
select blocked('resident: change a password past the code','update users set password_hash=''\x01''');
select blocked('resident: finish a sign-in','select finish_sign_in(1,''\x01'')');
select blocked('resident: give a code back','select otp_not_sent(1)');

-- AS gatex_app -
select blocked('nobody: ask for a saved answer','select * from earlier_answer(gen_random_uuid(),''\x00'')');
select blocked('nobody: keep an answer','select claim_answer(gen_random_uuid(),''\x00'')');
select blocked('nobody: list compounds','select * from open_compounds()');
select blocked('nobody: guess a pass','select * from public_pass(''aaaaaaaaaaaaaaaaaaaa'')');

-- AS gatex_auth -
select blocked('sign-in account: wrong code gives no account','select 1 where register_with_code(''+201000000001'',''\x00'',''en'',''\x01'',true) is not null');
select blocked('sign-in account: save a password before the code was checked','with c as materialized (select create_otp(''sms'',''+201000000001'',''sign_in'',''\x07'')) select 1 from c where register_with_code(''+201000000001'',''\x07'',''en'',''\x01'',true) is not null');
select blocked('sign-in account: change a password without a code','update users set password_hash=''\x01'' where id=1');
select blocked('sign-in account: finish without the right password','select 1 where finish_sign_in(1,''\x01'')');
select blocked('sign-in account: read passes through the shared page','select * from public_pass(''codecodecodecodecode1'')');
