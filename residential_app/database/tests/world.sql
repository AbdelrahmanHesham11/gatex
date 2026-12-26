-- Two compounds, A and B, with people in each. Every test starts from a fresh copy of this.
set client_min_messages=warning;
insert into compounds(name,status) values('A','live'),('B','live');
insert into areas(compound_id,name) values(1,'A'),(2,'A');insert into unit_types(compound_id,name,daily_pass_limit,monthly_fee) values(1,'Ap',10,2000),(2,'Ap',10,2000);
insert into gates(compound_id,name) values(1,'Main'),(2,'Main');
insert into units(compound_id,area_id,unit_type_id,number) values(1,1,1,'A1'),(1,1,1,'A2'),(2,2,2,'B1');
insert into users(mobile) values('+201000000001'),('+201000000002'),('+201000000003'),('+201000000004'),('+201000000005');
-- employees: 1 manager A, 2 manager B, 3 view only A, 4 guard A, 5 technician B
insert into staff(compound_id,kind,full_name,email,mobile,role_id,gate_id,status,password_hash) values
 (1,'office','ManA','ma@x.y',null,1,null,'active','h'),(2,'office','ManB','mb@x.y',null,1,null,'active','h'),
 (1,'office','ViewA','va@x.y',null,5,null,'active','h'),(1,'guard','GuardA',null,'+201555555551',null,1,'active',null),
 (2,'technician','TechB',null,'+201555555552',null,null,'active',null);
insert into admins(full_name,email,password_hash,totp_secret,is_super,status) values('Root','r@g.x','h','s',true,'active');
-- user1 owns A1, user2 owns A2 (neighbour), user3 owns B1, user4 driver in A1
select add_owner(1,1,'Omar','+201000000001',1),add_owner(2,2,'Nada','+201000000002',1),add_owner(3,3,'Bob','+201000000003',2);
insert into unit_members(compound_id,unit_id,user_id,residency_id,role,status,full_name,contract_mobile,relationship) values(1,1,4,1,'household','active','Driver','+201000000004','driver');
insert into digital_ids(member_id,secret) values(1,'s1'),(2,'s2'),(3,'s3');
insert into files(storage_key,content_type,size_bytes,uploaded_by_user_id) values('u1/contract-7f3a9c','application/pdf',1,1),('u2/idcard-9b21ee','image/jpeg',1,2),('u3/idcard-1c77ab','image/jpeg',1,3);
insert into guest_passes(share_code,compound_id,unit_id,created_by,guest_name,guest_mobile,visit_date) select 'codecodecodecodecode'||u,case when u=3 then 2 else 1 end,u,u,'Guest of '||u,'+20111',(now() at time zone 'Africa/Cairo')::date from generate_series(1,3)u;
insert into facilities(compound_id,name_en,name_ar,mode,capacity,max_per_booking,hours) values(1,'Pool','مسبح','shared',20,6,(select jsonb_object_agg(d,(select jsonb_agg(lpad(h::text,2,'0')||':00' order by h) from generate_series(0,23)h)) from generate_series(0,6)d)),(2,'Pool','مسبح','shared',20,6,(select jsonb_object_agg(d,(select jsonb_agg(lpad(h::text,2,'0')||':00' order by h) from generate_series(0,23)h)) from generate_series(0,6)d));
insert into bookings(compound_id,facility_id,unit_id,user_id,day,start_time) values(1,1,1,1,current_date+2,'10:00');
select create_monthly_fees(1,date_trunc('month',now())::date);
insert into notifications(user_id,compound_id,topic,title) values(1,1,'gate','n1'),(2,1,'gate','n2');
insert into private.signing_key(secret) values(gen_random_bytes(32));
-- admins: 1 super, 2 Setup role, 3 Support role
insert into admins(full_name,email,password_hash,totp_secret,role_id,status) values
 ('Setup','setup@g.x','h','s',(select id from roles where kind='admin' and name_en='Setup'),'active'),
 ('Support','support@g.x','h','s',(select id from roles where kind='admin' and name_en='Support'),'active');
insert into login_changes(user_id,old_mobile,new_mobile,method,new_verified_at,id_file_id) values(1,'+201000000001','+201099999999','id_check',now(),1);
insert into access_requests(compound_id,user_id,unit_number,role,full_name) values(1,5,'A1','owner','Eve');
