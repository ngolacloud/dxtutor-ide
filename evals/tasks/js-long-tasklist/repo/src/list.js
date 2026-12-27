/** A list is `{ next, tasks }`; a task is `{ id, title, done }`. */
export const empty = () => ({ next: 1, tasks: [] });

export function add(list, title) {
  const task = { id: list.next, title, done: false };
  return { next: list.next + 1, tasks: [...list.tasks, task] };
}

export function done(list, id) {
  if (!list.tasks.some((t) => t.id === id)) throw new RangeError(`no task ${id}`);
  return { ...list, tasks: list.tasks.map((t) => (t.id === id ? { ...t, done: true } : t)) };
}
