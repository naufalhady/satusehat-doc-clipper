import type { CheckState } from '@/types/extractor';

export interface TreeSectionNode {
  id: string;
  childIds: string[];
}

/**
 * Precomputes a map of sectionId -> all descendant section IDs in O(N).
 */
export function buildDescendantsMap(
  sections: TreeSectionNode[],
): Map<string, string[]> {
  const byId = new Map(sections.map((s) => [s.id, s]));
  const memo = new Map<string, string[]>();

  const collect = (id: string): string[] => {
    const cached = memo.get(id);
    if (cached) return cached;

    const node = byId.get(id);
    if (!node || node.childIds.length === 0) {
      memo.set(id, []);
      return [];
    }

    const result: string[] = [];
    for (const childId of node.childIds) {
      result.push(childId, ...collect(childId));
    }
    memo.set(id, result);
    return result;
  };

  for (const sec of sections) {
    collect(sec.id);
  }

  return memo;
}

/**
 * Returns all descendant section IDs for a given section.
 */
export function getDescendantIds(
  sections: TreeSectionNode[],
  sectionId: string,
  descendantsMap?: Map<string, string[]>,
): string[] {
  if (descendantsMap) {
    return descendantsMap.get(sectionId) ?? [];
  }
  return buildDescendantsMap(sections).get(sectionId) ?? [];
}

/**
 * Toggles a section and cascades the state down to all of its descendants.
 */
export function toggleSectionInTree(
  sections: TreeSectionNode[],
  selectedIds: Set<string>,
  targetId: string,
  nextChecked: boolean,
  descendantsMap?: Map<string, string[]>,
): Set<string> {
  const next = new Set(selectedIds);
  const affectedIds = [
    targetId,
    ...getDescendantIds(sections, targetId, descendantsMap),
  ];

  for (const id of affectedIds) {
    if (nextChecked) {
      next.add(id);
    } else {
      next.delete(id);
    }
  }

  return next;
}

/**
 * Computes checked / unchecked / indeterminate state for a section in Tree mode.
 */
export function getSectionCheckState(
  sections: TreeSectionNode[],
  selectedIds: Set<string>,
  sectionId: string,
  descendantsMap?: Map<string, string[]>,
): CheckState {
  const descendants = getDescendantIds(sections, sectionId, descendantsMap);
  const selfChecked = selectedIds.has(sectionId);

  if (descendants.length === 0) {
    return selfChecked ? 'checked' : 'unchecked';
  }

  let checkedCount = 0;
  for (const id of descendants) {
    if (selectedIds.has(id)) {
      checkedCount++;
    }
  }

  if (selfChecked && checkedCount === descendants.length) {
    return 'checked';
  }
  if (!selfChecked && checkedCount === 0) {
    return 'unchecked';
  }
  return 'indeterminate';
}
