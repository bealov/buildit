-- Utilitare comune pentru testele bazei de date (schema t, doar în baza temporară).
create schema t;
grant usage on schema t to anon, authenticated;
create table t.results (n serial primary key, name text not null, ok boolean not null, detail text);
grant insert, select on t.results to anon, authenticated;
grant usage on sequence t.results_n_seq to anon, authenticated;

create function t.record(p_name text, p_ok boolean, p_detail text default null) returns void
language sql as $$ insert into t.results (name, ok, detail) values (p_name, p_ok, p_detail) $$;

-- Interogarea trebuie să eșueze cu unul dintre codurile așteptate.
create function t.expect_error(p_name text, p_sql text, p_codes text[]) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform t.record(p_name, sqlstate = any (p_codes), sqlstate || ' ' || sqlerrm);
    return;
  end;
  perform t.record(p_name, false, 'nicio eroare');
end $$;

-- SELECT: numărul de rânduri vizibile.
create function t.expect_rows(p_name text, p_sql text, p_expected int) returns void
language plpgsql as $$
declare n int;
begin
  execute format('select count(*) from (%s) q', p_sql) into n;
  perform t.record(p_name, n = p_expected, format('rânduri=%s, așteptat=%s', n, p_expected));
exception when others then
  perform t.record(p_name, false, sqlstate || ' ' || sqlerrm);
end $$;

-- UPDATE/INSERT/DELETE: numărul de rânduri afectate.
create function t.expect_affected(p_name text, p_sql text, p_expected int) returns void
language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  perform t.record(p_name, n = p_expected, format('afectate=%s, așteptat=%s', n, p_expected));
exception when others then
  perform t.record(p_name, false, sqlstate || ' ' || sqlerrm);
end $$;

create function t.expect_true(p_name text, p_sql text) returns void
language plpgsql as $$
declare v boolean;
begin
  execute p_sql into v;
  perform t.record(p_name, coalesce(v, false), coalesce(v::text, 'null'));
exception when others then
  perform t.record(p_name, false, sqlstate || ' ' || sqlerrm);
end $$;

grant execute on all functions in schema t to anon, authenticated;
