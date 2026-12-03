export const OPTION_LIMITS = { groups: 8, choices: 12, label: 80 };

export function resolveProductOptions(product, selection, { partial = false } = {}) {
  const groups = product.optionGroups;
  if (!Array.isArray(groups) || !Array.isArray(selection) || selection.length > groups.length) return null;
  const byGroup = new Map();
  for (const item of selection) {
    if (!item || typeof item.groupId !== 'string' || !Array.isArray(item.optionIds) || byGroup.has(item.groupId)) return null;
    byGroup.set(item.groupId, item.optionIds);
  }
  if ([...byGroup.keys()].some(id => !groups.some(group => group.id === id))) return null;

  let cents = Math.round(product.price * 100);
  const summary = [];
  for (const group of groups) {
    const ids = byGroup.get(group.id) || [];
    if ((!partial && ids.length < group.min) || ids.length > group.max || new Set(ids).size !== ids.length) return null;
    const chosen = group.options.filter(option => ids.includes(option.id));
    if (chosen.length !== ids.length) return null;
    if (chosen.length) summary.push({ label: group.label, options: chosen.map(option => option.label) });
    cents += chosen.reduce((sum, option) => sum + Math.round(option.price * 100), 0);
  }
  return { summary, unitPrice: cents / 100 };
}

export function compatibleCartOptions(product, item) {
  if (product.optionGroups) return Boolean(resolveProductOptions(product, item.selection));
  if (item.selection) return false;
  return product.isCustomizable ? Boolean(item.size) : !item.size;
}
