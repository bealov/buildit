-- Afișează rezultatele și eșuează dacă vreun test a eșuat.
\o
select case when ok then 'ok  ' else 'FAIL' end as status, name, detail from t.results order by n;
select count(*) filter (where ok) as trecute, count(*) filter (where not ok) as esuate from t.results;
do $$ begin
  if exists (select 1 from t.results where not ok) then
    raise exception 'Unele teste ale bazei de date au eșuat.';
  end if;
end $$;
