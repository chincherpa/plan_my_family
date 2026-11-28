-- Unterpunkte können optional mehrere Bearbeiter haben (z. B. „Geschenk besorgen“: Papa und Lena).
--
-- assignee_ids ersetzt die bisherige Einzelspalte assignee_id; vorhandene
-- Zuweisungen werden übernommen. assignee_id bleibt vorerst stehen, damit eine
-- noch laufende ältere App-Version nicht bricht, und wird von der neuen App
-- nicht mehr gelesen oder geschrieben. Kann in einer späteren Migration entfernt werden.

alter table todo_items add column assignee_ids uuid[] not null default '{}';

update todo_items
set assignee_ids = array[assignee_id]
where assignee_id is not null;

create index todo_items_assignee_ids_idx on todo_items using gin (assignee_ids);

-- Ein Array kann keinen Fremdschlüssel haben: Wird ein Familienmitglied
-- gelöscht, verschwindet es per Trigger aus allen Unterpunkten.
create or replace function remove_member_from_todo_items()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  update todo_items
  set assignee_ids = array_remove(assignee_ids, old.id)
  where old.id = any(assignee_ids);
  return old;
end;
$$;

create trigger family_members_remove_from_todo_items
  after delete on family_members
  for each row execute function remove_member_from_todo_items();
