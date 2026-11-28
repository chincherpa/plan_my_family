-- Manuelle Reihenfolge der Todos (Drag & Drop auf /todos).
-- Kommazahl, damit ein verschobenes Todo nur einen neuen Wert zwischen seinen
-- Nachbarn bekommt (ein einziges UPDATE statt Neunummerierung der Liste).
-- Bestehende Todos: Anlagereihenfolge in 1000er-Schritten.

alter table todos add column sort_order double precision not null default 0;

update todos t
set sort_order = s.rn * 1000
from (
  select id, row_number() over (partition by family_id order by created_at) as rn
  from todos
) s
where t.id = s.id;
