export const ORB_DESIGNS = [
  { id: 'hex', label: 'Transforming Hex Orb' },
  { id: 'singularity', label: 'Singularity Orb' },
  { id: 'fiery', label: 'Fiery Orb' },
];

export function getSavedOrbDesign() {
  try {
    const saved = localStorage.getItem('mirai_orb_design');
    return ORB_DESIGNS.some((orb) => orb.id === saved) ? saved : 'hex';
  } catch {
    return 'hex';
  }
}
