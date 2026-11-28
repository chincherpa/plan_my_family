import TodosView from "@/components/todos/TodosView";

export default async function TodosPage({
  searchParams,
}: {
  searchParams: Promise<{ todo?: string }>;
}) {
  const { todo } = await searchParams;
  return <TodosView key={todo ?? "all"} focusId={todo} />;
}
