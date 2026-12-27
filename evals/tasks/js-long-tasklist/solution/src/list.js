/** A list is `{ next, tasks }`; a task is `{ id, title, done, priority, tags }`; 1 is the most urgent priority, 5 the least. */
export const empty = () => ({ next: 1, tasks: [] });

export function add(list, title, priority = 3) {
  if (!Number.isInteger(priority) || priority < 1 || priority > 5) throw new RangeError(`not a priority: ${priority}`);
  const task = { id: list.next, title, done: false, priority, tags: [] };
  return { next: list.next + 1, tasks: [...list.tasks, task] };
}

function change(list, id, f) {
  if (!list.tasks.some((t) => t.id === id)) throw new RangeError(`no task ${id}`);
  return { ...list, tasks: list.tasks.map((t) => (t.id === id ? f(t) : t)) };
}

export const done = (list, id) => change(list, id, (t) => ({ ...t, done: true }));

export const tag = (list, id, name) =>
  change(list, id, (t) => (t.tags.includes(name) ? t : { ...t, tags: [...t.tags, name] }));

export const withTag = (list, name) => list.tasks.filter((t) => t.tags.includes(name));

export const sorted = (list) => [...list.tasks].sort((a, b) => a.priority - b.priority);
