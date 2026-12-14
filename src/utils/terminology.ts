export const CANONICAL_TERMS = {
  roles: {
    super_admin: 'Super Admin',
    admin: 'Admin',
    executive: 'Executive',
    field_executive: 'Field Executive',
  },
  entities: {
    enquiry: 'Enquiry',
    property: 'Inventory',
    visit: 'Visit',
    meeting: 'Meeting',
    closingDeal: 'Closing Deal',
    closedDeal: 'Closed Deal',
    task: 'Task',
    openPool: 'Open Pool',
  },
} as const;

export function formatRoleLabel(role?: string): string {
  if (!role) return 'Staff';
  const key = role.toLowerCase() as keyof typeof CANONICAL_TERMS.roles;
  if (CANONICAL_TERMS.roles[key]) return CANONICAL_TERMS.roles[key];
  return role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
