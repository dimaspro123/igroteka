export const comparisonLimit = 5;

export function canAddComparison(ids, id) {
  return ids.includes(id) || ids.length < comparisonLimit;
}

export function createComparisonList(initial = []) {
  const ids = [...new Set(initial)];
  const api = {
    add(id) {
      if (!canAddComparison(ids, id)) {
        throw Object.assign(new Error('Можно сравнить не больше пяти игр.'), { code: 'COMPARISON_LIMIT' });
      }
      if (!ids.includes(id)) ids.push(id);
      return api.list();
    },
    remove(id) {
      const index = ids.indexOf(id);
      if (index >= 0) ids.splice(index, 1);
      return api.list();
    },
    toggle(id) {
      return ids.includes(id) ? api.remove(id) : api.add(id);
    },
    list() {
      return [...ids];
    },
  };
  return api;
}
