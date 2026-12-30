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
select blocked('a pass after the resident cancelled one: it still counts',gp('c',1,0));
do $$begin execute gp('m',1,2); execute gp('n',1,2); end$$;
update guest_passes set status='cancelled',cancelled_at=now(),cancelled_by_staff=1,reason_code='pass.security' where share_code like 'mx%';
select works('a pass after management cancelled one',gp('o',1,2));
select blocked('moving a pass to another day','update guest_passes set visit_date=visit_date+1 where id=1');
select is_true('first scan is accepted',(select accepted from scan_guest_pass('codecodecodecodecode1',1)));
select is_true('second scan is refused',(select reject_reason='already_used' from scan_guest_pass('codecodecodecodecode1',1)));
select is_true('pass of another compound is refused',(select reject_reason='wrong_compound' from scan_guest_pass('codecodecodecodecode3',1)));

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
insert into users(mobile) values('+201000000071');
insert into login_changes(user_id,old_mobile,new_mobile,method,old_verified_at) select id,mobile,'+201000000072','old_code',now() from users where mobile='+201000000071';
select blocked('changing to a number nobody confirmed',format('select complete_login_change(%s)',(select id from login_changes where new_mobile='+201000000072')));
select blocked('marking it done by hand',$$update login_changes set status='done',finished_at=now() where new_mobile='+201000000072'$$);
update login_changes set new_verified_at=now() where new_mobile='+201000000072';
select complete_login_change((select id from login_changes where new_mobile='+201000000072'));
select is_true('a code to both numbers changes it',exists(select 1 from users where mobile='+201000000072' and mobile_proven));
insert into login_changes(user_id,old_mobile,new_mobile,method,old_verified_at,new_verified_at) select id,mobile,'+201000000073','old_code',now()-interval '16 minutes',now() from users where mobile='+201000000072';
select blocked('an old code used after 15 minutes',format('select complete_login_change(%s)',(select id from login_changes where new_mobile='+201000000073')));
update login_changes set old_verified_at=now(),new_verified_at=now()-interval '16 minutes' where new_mobile='+201000000073';
select blocked('a new number confirmed more than 15 minutes ago',format('select complete_login_change(%s)',(select id from login_changes where new_mobile='+201000000073')));
delete from login_changes where new_mobile in ('+201000000072','+201000000073'); delete from users where mobile='+201000000072';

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
select is_true('every reason has both languages',(select bool_and(length(label_ar)>3) and count(*)=26 from decision_reasons));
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

-- Importing apartments
update compounds set status='live' where id=1; delete from gate_entries;
create temp table f as select * from import_units(1,'x.csv','[{"row_no":1,"number":"N1","area":"A","type":"Ap"},{"row_no":2,"number":"n1","area":"A","type":"Ap"},{"row_no":3,"number":"A1","area":"A","type":"Ap"},
 {"row_no":4,"number":"N4","area":"Z","type":"Ap"},{"row_no":5,"number":"N5","area":"A","type":"Z"},{"row_no":6,"number":"N6","area":"A","type":"Ap","owner_name":"x","owner_mobile":"0100"},{"row_no":7,"number":"N7","area":"A","type":"Ap","owner_mobile":"+201000000099"},{"row_no":8,"number":" ","area":"A","type":"Ap"}]',true);
select is_true('import: every kind of mistake is found',(select string_agg(row_no||error,',' order by row_no)='2duplicate_number,3duplicate_number,4unknown_area,5unknown_type,6bad_mobile,7missing_value,8missing_value' from f));
select is_true('import: nothing is added while something is wrong',not exists(select 1 from units where number='N1') and not exists(select 1 from unit_imports));
select is_true('import: a good file is added',(select count(*)=0 from import_units(1,'x.csv','[{"row_no":1,"number":"N1","area":"a","type":"AP","owner_name":"Omar","owner_mobile":"+201000000002"},{"row_no":2,"number":"N2","area":"A","type":"Ap"}]',true)));
select is_true('import: an owner who has the app gets in at once',exists(select 1 from unit_members m join units u on u.id=m.unit_id where u.number='N1' and m.user_id=2 and m.role='owner' and m.status='active'));

-- What employees hear
delete from staff_notifications; insert into staff_alert_settings values(3,'new_request',false);
insert into maintenance_requests(compound_id,unit_id,user_id,category,description,created_at) values(1,2,2,'plumbing','Leaking tap',now()-interval '5 hours');
select is_true('a new repair reaches the manager, not somebody who turned it off, not compound B',(select array_agg(staff_id)=array[1::bigint] from staff_notifications where alert='new_request'));
select alert_management(); select alert_management();
select is_true('a repair without a technician is told once',(select count(*)=2 from staff_notifications where alert='no_technician'));
insert into gate_entries(compound_id,gate_id,kind,accepted,reject_reason,person_name) select 1,1,'guest',false,'unknown_code','Unknown' from generate_series(1,4);
select is_true('4 refused scans are no problem yet',not exists(select 1 from staff_notifications where alert='gate_problem'));
insert into gate_entries(compound_id,gate_id,kind,accepted,reject_reason,person_name) select 1,1,'guest',false,'unknown_code','Unknown' from generate_series(1,4);
select is_true('5 refused scans are told once',(select count(*)=2 from staff_notifications where alert='gate_problem'));
insert into residencies(compound_id,unit_id,kind,contract_ends_on) values(1,2,'tenant',current_date+5);
select staff_extend_rental(1,(select id from residencies where kind='tenant' and unit_id=2 and ended_at is null),current_date+300);
select is_true('a rental goes on',exists(select 1 from residencies where unit_id=2 and contract_ends_on=current_date+300));

-- wrong passwords from strangers don't lock out a computer the employee used before
select start_password_check('lock@x.y','7.7.7.'||(g/5)) from generate_series(0,59) g \g /dev/null
select is_true('60 wrong tries stop an unknown computer',not start_password_check('lock@x.y','8.8.8.8'));
select is_true('but not a known one',start_password_check('lock@x.y','8.8.8.8','d1'));
select start_password_check('lock@x.y','8.8.8.8','d1') from generate_series(1,4) \g /dev/null
select is_true('a known one has 5 tries itself',not start_password_check('lock@x.y','8.8.8.8','d1'));
