-- Normal use has to keep working while the attacks are blocked.

-- AS gatex_app user:1
select works('home screen','select 1 where app_home(1,1)->>''residency_id''=''1''');
select works('make a pass','insert into guest_passes(share_code,compound_id,unit_id,created_by,guest_name,guest_mobile,visit_date) values(''longenoughcode0000000004'',1,1,1,''Ali'',''+20111'',(now() at time zone ''Africa/Cairo'')::date) returning id');
select works('cancel own pass','update guest_passes set status=''cancelled'',cancelled_at=now() where id=1');
select works('book the pool','insert into bookings(compound_id,facility_id,unit_id,user_id,day,start_time,people) values(1,1,1,1,current_date+3,''10:00'',2)');
select works('cancel own booking','update bookings set status=''cancelled'',cancelled_at=now() where id=1');
select works('report a problem','insert into maintenance_requests(compound_id,unit_id,user_id,category,description) values(1,1,1,''plumbing'',''Leaking tap'')');
select works('add a family member','with m as (insert into unit_members(compound_id,unit_id,residency_id,role,status,full_name,contract_mobile,relationship,added_by_user_id) values(1,1,1,''household'',''waiting'',''Nour'',''+201000000077'',''family'',1) returning id) select id from m');
select works('ask to change the driver''s passes','insert into household_requests(compound_id,member_id,kind,requested_by,new_can_create_passes) values(1,4,''pass_access'',1,false)');
select works('change own email','insert into profile_changes(compound_id,user_id,unit_id,field,new_value) values(1,1,1,''email'',''a@b.c'')');
select works('attach own file to a sale','insert into ownership_transfers(compound_id,unit_id,requested_by,buyer_name,buyer_mobile,contract_file_id) values(1,1,1,''Salma'',''+201000000055'',1)');
select works('see own fee','select 1 from fee_balances where remaining=2000');
select works('read own notification','update notifications set read_at=now()');
select works('write a neighbour post','insert into posts(compound_id,kind,status,title_en,body_en,author_user_id) values(1,''neighbour'',''waiting'',''Bike'',''For sale'',1)');
select works('remove own driver','select my_remove_member(4)');
select works('delete own account','select my_delete_account()');

-- AS gatex_app user:5
select works('new person asks for an apartment','insert into access_requests(compound_id,user_id,unit_number,role,full_name) values(1,5,''A2'',''owner'',''Eve'')');

-- AS gatex_dash staff:1
select works('manager: overview','select 1 where dash_overview(1) is not null');
select works('manager: add owner','select staff_add_owner(1,1,5,''Eve'',''+201000000005'')');
select works('manager: start rental','select staff_start_rental(1,1,''Tam'',''+201000000066'',current_date+90)');
select works('manager: reject a request','update access_requests set status=''rejected'',reason_code=''access.unreadable'',decided_by=1,decided_at=now() where id=1');
select works('manager: write a post','insert into posts(compound_id,kind,status,title_en,body_en,title_ar,body_ar,author_staff_id,published_at) values(1,''announcement'',''published'',''t'',''b'',''t'',''b'',1,now())');
select works('manager: record an office payment','insert into payments(compound_id,service_fee_id,amount,method,status,recorded_by,paid_at) values(1,1,500,''office'',''succeeded'',1,now())');
select works('manager: close an hour','select staff_close_slot(1,1,current_date+2,''10:00'',''booking.repairs'')');
select works('manager: add an employee','select add_employee(1,null,1,''office'',''New'',''new@x.y'',null,2,null,''tok'')');
select works('manager: approve ID check','select staff_approve_login(1,1)');
select works('manager: approve a request','select decide_access(1,null,1,1,null,null)');
select works('manager: reject a request with a reason','select decide_access(1,null,1,null,''access.unreadable'',null)');
select works('manager: stop an employee','select set_employee_access(1,null,3,false)');
select works('manager: remove an apartment','select staff_remove_unit(1,1)');
select works('manager: import apartments','select 1 where not exists(select 1 from import_units(1,''f.xlsx'',''[{"row_no":1,"number":"C1","area":"a","type":"ap","owner_name":"Hala","owner_mobile":"+201000000077"}]'',true))');
select works('manager: turn an alert off','insert into staff_alert_settings values(1,''new_request'',false)');
select works('manager: cancel a guest pass','update guest_passes set status=''cancelled'',cancelled_at=now(),cancelled_by_staff=1,reason_code=''pass.security'' where id=1');
select works('manager: change the office hours','update compounds set office_phone=''19888'' where id=1');

-- AS gatex_dash staff:4
select works('guard: scan a pass','select 1 from guard_scan(4,1,''codecodecodecodecode1'') where accepted or reject_reason is not null');

-- AS gatex_admin admin:1
select works('admin: new compound','select create_compound(1,''C'',''M'',''m@c.c'',''t1'')');
select works('admin: add a facility','select add_facility(null,1,1,''Gym'',''جيم'',''shared'',10::smallint,2::smallint,90::smallint,''{"5":["10:00","11:30"]}'')');
select works('admin: change a role','select set_role_permission(1,1,''add_facilities'',2::smallint)');

-- AS gatex_auth -
select works('sign-in: send and check a code','select 1 where create_otp(''sms'',''+201000000001'',''sign_in'',''\x01'',''1.1.1.1'')>0 and true');
select works('sign-in: new session','insert into web_sessions(token_hash,user_id,expires_at) values(''\x09'',1,now()+interval ''1 day'')');

-- AS gatex_admin admin:3
select works('Support admin rejects a request','update access_requests set status=''rejected'',reason_code=''access.unreadable'',decided_by_admin=3,decided_at=now() where id=1');

-- AS gatex_app user:5
select works('new person sees compounds to join','select * from open_compounds()');

-- AS gatex_app -
select works('guest opens the shared pass','select * from public_pass(''codecodecodecodecode1'')');

-- AS gatex_app user:4
select works('driver opens the Digital ID for the first time','insert into digital_ids(member_id,secret) values(4,''x'')');
