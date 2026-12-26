-- The business rules, run as the owner.
\set d '((now() at time zone ''Africa/Cairo'')::date)'
update unit_types set daily_pass_limit=2;
create function gp(c text,u bigint,k int) returns text language sql as $$select format('insert into guest_passes(share_code,compound_id,unit_id,created_by,guest_name,visit_date) values(%L,1,1,%s,''Guest'',(now() at time zone ''Africa/Cairo'')::date+%s)',rpad(c,24,'x'),u,k)$$;
create function bk(k int,h text,n int) returns text language sql as $$select format('insert into bookings(compound_id,facility_id,unit_id,user_id,day,start_time,people) values(1,1,1,1,(now() at time zone ''Africa/Cairo'')::date+%s,%L,%s)',k,h,n)$$;

-- Guest passes
select works('pass for today',gp('a',1,0)); select works('pass 30 days ahead',gp('a',1,30));
select blocked('pass 31 days ahead',gp('a',1,31)); select blocked('pass for yesterday',gp('a',1,-1));
do $$begin execute gp('b',1,0); end$$;
select blocked('a third pass when the limit is 2',gp('c',1,0));
update guest_passes set status='cancelled',cancelled_at=now() where share_code like 'bx%';
select works('a pass after cancelling one',gp('c',1,0));
select blocked('moving a pass to another day','update guest_passes set visit_date=visit_date+1 where id=1');
select is_true('first scan is accepted',(select accepted from scan_guest_pass('codecodecodecodecode1',1,4)));
select is_true('second scan is refused',(select reject_reason='already_used' from scan_guest_pass('codecodecodecodecode1',1,4)));
select is_true('pass of another compound is refused',(select reject_reason='wrong_compound' from scan_guest_pass('codecodecodecodecode3',1,4)));
select blocked('guard scans at a gate of another compound','select scan_guest_pass(''codecodecodecodecode3'',2,4)');

-- Bookings
select works('book 6 people',bk(3,'10:00',6)); select blocked('book 7 people when 6 is the most',bk(3,'10:00',7));
select blocked('book yesterday',bk(-1,'10:00',1)); select blocked('book too far ahead',bk(7,'10:00',1));
do $$begin execute bk(3,'10:00',1); execute bk(3,'11:00',1); end$$;
select blocked('a third booking in one day',bk(3,'12:00',1));
select is_true('closing an hour cancels its bookings',close_slot(1,:d+3,'10:00',1,'booking.repairs')=1);
select blocked('book a closed hour',bk(3,'10:00',1));

-- Fees
insert into payments(compound_id,service_fee_id,amount,method,status,recorded_by,paid_at) values(1,1,500,'office','succeeded',1,now());
select is_true('500 paid of 2,000 leaves 1,500',(select remaining=1500 from fee_balances where id=1));
select blocked('paying more than what is left','insert into payments(compound_id,service_fee_id,amount,method,status) values(1,1,1501,''in_app'',''pending'')');
select create_monthly_fees(1,date_trunc('month',now())::date);
select is_true('a fee is billed once a month',(select count(*)=2 from service_fees));

-- Sign-in number
update staff set language='ar' where id=3; insert into login_changes(user_id,old_mobile,new_mobile,method,new_verified_at,id_file_id) values(2,'+201000000002','+201088888888','id_check',now(),2); update users set language='ar' where id=2;
select approve_login_by_id(1,1);
select is_true('sign-in warning in English',exists(select 1 from notifications where user_id=1 and title like 'Your sign-in number%'));
select approve_login_by_id(2,1);
select is_true('sign-in warning in Arabic',exists(select 1 from notifications where user_id=2 and title like 'سيتغير رقم دخولك%'));

-- A rental: the tenant gets a separate household and the owner stays
select start_rental(1,'Tamer','+201000000005',:d+20,1);
select is_true('the tenant has a separate household',(select count(distinct residency_id)=2 from unit_members where unit_id=1 and status='active'));
select is_true('the owner keeps access',exists(select 1 from unit_members where user_id=1 and unit_id=1 and status='active'));
select is_true('the new tenant sees no old passes',not exists(select 1 from guest_passes g join unit_members m using(residency_id) where m.role='tenant' and m.unit_id=1));

-- A sale. User 2 is a second owner and uses the app in Arabic.
select add_owner(1,2,'Nada','+201000000002',1);
insert into ownership_transfers(compound_id,unit_id,requested_by,buyer_name,buyer_mobile,contract_file_id) values(1,1,1,'Salma','+201000000055',1);
select is_true('the other owner is asked in Arabic',exists(select 1 from notifications where user_id=2 and title like 'هل توافق%' and body='إلى Salma'));
select blocked('approve before every owner accepted','select approve_transfer(1,1,null)');
insert into files(storage_key,content_type,size_bytes,uploaded_by_admin_id) values('signed','application/pdf',1,3);
select blocked('Setup admin records an owner''s yes','insert into transfer_answers(transfer_id,member_id,accepted,signed_file_id,recorded_by_admin) select 1,id,true,4,2 from unit_members where unit_id=1 and user_id=2');
select blocked('admin records a yes without the paper','insert into transfer_answers(transfer_id,member_id,accepted,recorded_by_admin) select 1,id,true,3 from unit_members where unit_id=1 and user_id=2');
select blocked('admin records a no for an owner','insert into transfer_answers(transfer_id,member_id,accepted,signed_file_id,recorded_by_admin) select 1,id,false,4,3 from unit_members where unit_id=1 and user_id=2');
insert into transfer_answers(transfer_id,member_id,accepted,signed_file_id,recorded_by_admin) select 1,id,true,(select id from files where storage_key='signed'),3 from unit_members where unit_id=1 and user_id=2;
select is_true('that owner is told in Arabic',exists(select 1 from notifications where user_id=2 and title like 'سجلت الإدارة%'));
select blocked('approve while a fee is unpaid','select approve_transfer(1,null,3)');
insert into payments(compound_id,service_fee_id,amount,method,status,recorded_by,paid_at) values(1,1,1500,'office','succeeded',1,now());
select blocked('Setup admin approves a sale','select approve_transfer(1,null,2)');
select is_true('Support admin approves the sale',approve_transfer(1,null,3)>0);
select is_true('the sellers are out and the buyer is in',(select string_agg(full_name,',')='Salma' from unit_members where unit_id=1 and role='owner' and status='active'));
select is_true('the tenant stays',exists(select 1 from unit_members where unit_id=1 and role='tenant' and status='active'));

-- Languages
select is_true('every reason has both languages',(select bool_and(length(label_ar)>3) and count(*)=25 from decision_reasons));
update access_requests set created_at=now()-interval '25 hours';
select alert_management(); select alert_management();
select is_true('late alert once, in English',(select count(*)=1 from staff_notifications where staff_id=1 and title='Eve has waited 24 hours'));
select is_true('late alert once, in Arabic',(select count(*)=1 from staff_notifications where staff_id=3 and title='طلب Eve ينتظر منذ 24 ساعة'));
select is_true('rental alert in Arabic',exists(select 1 from staff_notifications where staff_id=3 and title like 'ينتهي إيجار A1 في %'));
insert into posts(compound_id,kind,status,title_en,body_en,title_ar,body_ar,author_staff_id,publish_at,send_notification) values(1,'announcement','scheduled','Pool opens','b','المسبح يفتح','ب',1,now()-interval '1 minute',true);
select publish_due_posts();
select is_true('a scheduled post is sent in Arabic',exists(select 1 from notifications where user_id=2 and title='المسبح يفتح'));
select blocked('announcement in one language','insert into posts(compound_id,kind,status,title_en,body_en,author_staff_id,published_at) values(1,''announcement'',''published'',''t'',''b'',1,now())');

-- Roles, admins and the log
select set_role_permission(1,5,'fees',1::smallint);
select is_true('changing a role changes its employees',exists(select 1 from staff_permissions where staff_id=3 and page='fees'));
select blocked('editing one person who has a role','insert into staff_permissions values(3,''news'',2)');
select blocked('employee gives a role stronger than their own','select check_not_stronger(3,1)');
select blocked('stopping the last super admin','update admins set status=''stopped'' where id=1');
select blocked('opening a compound before setup','select set_compound_status(1,create_compound(1,''C'',''M'',''m@c.c'',''t''),''live'')');
select blocked('changing the activity log','update activity_log set action=''x''');
select blocked('deleting the activity log','delete from activity_log');
select set_compound_status(1,1,'stopped');
select blocked('a pass in a stopped compound',gp('z',1,1));
