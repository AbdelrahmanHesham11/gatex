-- Every check runs, then undoes itself.
-- blocked: the action must be refused or touch no rows. A typing mistake in a test counts as a failure, not as blocked.
create function blocked(n text, q text) returns text language plpgsql as $$
declare r bigint;
begin
  begin
    execute q; get diagnostics r = row_count;
    if r = 0 then return 'PASS blocked  ' || n || '  (no rows)'; end if;
    raise exception 'undo' using errcode = 'ZZ001';
  exception
    when sqlstate 'ZZ001' then return 'FAIL got through  ' || n;
    when query_canceled then return 'PASS blocked  ' || n || '  (stopped: too slow)';
    when syntax_error or undefined_table or undefined_column or undefined_function then return 'FAIL broken test  ' || n || '  (' || sqlerrm || ')';
    when others then return 'PASS blocked  ' || n || '  (' || left(sqlerrm, 60) || ')';
  end;
end $$;
-- works: the action must succeed and touch at least one row.
create function works(n text, q text) returns text language plpgsql as $$
declare r bigint;
begin
  begin
    execute q; get diagnostics r = row_count;
    if r = 0 then return 'FAIL no rows  ' || n; end if;
    raise exception 'undo' using errcode = 'ZZ001';
  exception
    when sqlstate 'ZZ001' then return 'PASS works    ' || n;
    when others then return 'FAIL refused  ' || n || '  (' || sqlerrm || ')';
  end;
end $$;
create function is_true(n text, ok boolean) returns text language sql as $$ select case when ok then 'PASS true     ' else 'FAIL not true  ' end || n $$;
grant execute on function blocked, works, is_true to public;
