// Who may do what, per company. Pure: tested in scripts/test-permissions.ts.
//
// Every action has today's default and the roles it may ever be given.
// Admins can tick boxes in Settings, Permissions, but only inside `grantable`:
// some powers stay fixed because they guard the company itself (secrets,
// integrations, the teams themselves, payroll for anyone below HR).
//
// Ticking a box never crosses the team wall: a team lead given "add
// clients" adds them to their own team. That wall lives in lib/scope.ts and
// the routes, not here.

export type Role = "ADMIN" | "HR" | "TEAM_LEAD" | "EMPLOYEE";
/** The roles that can be ticked or unticked. Admin always has everything. */
export const GRANTEES = ["HR", "TEAM_LEAD", "EMPLOYEE"] as const;
export type Grantee = (typeof GRANTEES)[number];

export type PermissionGroup = "People" | "Clients" | "Tasks and shifts" | "Attendance and pay" | "Company";

type Def = {
  group: PermissionGroup;
  label: string;
  description: string;
  defaults: Grantee[];
  grantable: Grantee[];
  /** Shown when nobody below Admin can ever be given it. */
  lockedReason?: string;
};

export const ACTIONS = {
  addPeople: {
    group: "People",
    label: "Add people",
    description: "Invite new people. Team leads add employees to their own team only.",
    defaults: ["HR", "TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD"],
  },
  manageUsers: {
    group: "People",
    label: "Change roles, teams and sign-in",
    description: "Move people between teams, change roles, switch accounts off, see pending invites. HR never changes an admin.",
    defaults: ["HR"],
    grantable: ["HR"],
  },
  manageClients: {
    group: "Clients",
    label: "Add and edit clients",
    description: "Create clients, edit their details and switch them off. Team leads work on their own team's clients and can't move them to another team.",
    defaults: [],
    grantable: ["HR", "TEAM_LEAD"],
  },
  manageProperties: {
    group: "Clients",
    label: "Manage properties and units",
    description: "Add and edit properties, units and tenancies.",
    defaults: ["TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD", "EMPLOYEE"],
  },
  manageKnowledgeBase: {
    group: "Clients",
    label: "Manage the knowledge base and listings",
    description: "Edit listing details, run health checks, import reviews and see Performance.",
    defaults: ["TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD", "EMPLOYEE"],
  },
  manageClientFiles: {
    group: "Clients",
    label: "Manage client files",
    description: "Add and remove file links on a client.",
    defaults: ["TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD", "EMPLOYEE"],
  },
  manageShiftSchedule: {
    group: "Tasks and shifts",
    label: "Manage the shift schedule",
    description: "Plan who works which shift, and edit shift types.",
    defaults: ["TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD"],
  },
  manageChecklists: {
    group: "Tasks and shifts",
    label: "Manage checklists",
    description: "Edit the check-out checklist.",
    defaults: ["TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD"],
  },
  assignTasks: {
    group: "Tasks and shifts",
    label: "Assign tasks to others",
    description: "Hand a task to someone else in the team.",
    defaults: ["TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD", "EMPLOYEE"],
  },
  manageRecurringTasks: {
    group: "Tasks and shifts",
    label: "Manage recurring tasks",
    description: "Create, edit and delete tasks that repeat on a shift.",
    defaults: ["HR", "TEAM_LEAD", "EMPLOYEE"],
    grantable: ["HR", "TEAM_LEAD", "EMPLOYEE"],
  },
  pinNotices: {
    group: "Tasks and shifts",
    label: "Pin notices",
    description: "Keep an announcement above the other notices. Anyone can post one.",
    defaults: ["HR", "TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD", "EMPLOYEE"],
  },
  viewAllAttendance: {
    group: "Attendance and pay",
    label: "See the team's attendance",
    description: "See everyone's check-ins, not just your own.",
    defaults: ["HR", "TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD"],
  },
  editAttendance: {
    group: "Attendance and pay",
    label: "Approve and correct attendance",
    description: "Approve missed punches and overtime, and correct times. Nobody approves their own.",
    defaults: ["HR", "TEAM_LEAD"],
    grantable: ["HR", "TEAM_LEAD"],
  },
  managePayroll: {
    group: "Attendance and pay",
    label: "Salaries and payroll",
    description: "See and change salaries, and run monthly payroll.",
    defaults: ["HR"],
    grantable: ["HR"],
  },
  manageSquads: {
    group: "Company",
    label: "Create and close teams",
    description: "The teams inside the company.",
    defaults: [],
    grantable: [],
    lockedReason: "Only admins change the company's teams.",
  },
  manageNotificationSettings: {
    group: "Company",
    label: "Company settings, AI and notifications",
    description: "Discord and Slack, AI keys, review email sync and these permissions.",
    defaults: [],
    grantable: [],
    lockedReason: "Holds the company's keys and secrets, so it stays with admins.",
  },
  manageIntegrations: {
    group: "Company",
    label: "Client integrations",
    description: "Connect a client's outside services.",
    defaults: [],
    grantable: [],
    lockedReason: "Connects outside accounts, so it stays with admins.",
  },
  manageGoogleSheets: {
    group: "Company",
    label: "Google Sheets sync",
    description: "Create a client's sheet and sync it.",
    defaults: [],
    grantable: [],
    lockedReason: "Uses the company's Google account, so it stays with admins.",
  },
} satisfies Record<string, Def>;

export type Action = keyof typeof ACTIONS;
export const ACTION_KEYS = Object.keys(ACTIONS) as Action[];

/** What the company has chosen: for each action it changed, the roles that have it. */
export type Grants = Partial<Record<Action, Grantee[]>>;

const def = (a: Action): Def => ACTIONS[a];

/** Does this role have this action in this company? */
export function allowed(role: Role, action: Action, grants: Grants | null | undefined): boolean {
  if (role === "ADMIN") return true;
  const d = def(action);
  // Whatever is stored, never beyond what the action may be given.
  if (!d.grantable.includes(role)) return false;
  return (grants?.[action] ?? d.defaults).includes(role);
}

/** Every action for one role: handed to pages and the nav. */
export function resolveAll(role: Role, grants: Grants | null | undefined): Record<Action, boolean> {
  return Object.fromEntries(ACTION_KEYS.map((a) => [a, allowed(role, a, grants)])) as Record<Action, boolean>;
}

/** Reads whatever JSON is stored, dropping unknown actions and roles. */
export function parseGrants(raw: unknown): Grants {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Grants = {};
  for (const a of ACTION_KEYS) {
    const v = (raw as Record<string, unknown>)[a];
    if (Array.isArray(v)) out[a] = GRANTEES.filter((g) => v.includes(g) && def(a).grantable.includes(g));
  }
  return out;
}

/** The full picture for the Settings grid: for every action, which grantees have it. */
export function effective(grants: Grants | null | undefined): Record<Action, Grantee[]> {
  return Object.fromEntries(ACTION_KEYS.map((a) => [a, GRANTEES.filter((g) => allowed(g, a, grants))])) as Record<Action, Grantee[]>;
}

export type Change = { action: Action; role: Grantee; allowed: boolean };

/**
 * Turn the grid an admin submits into what gets stored plus the audit rows.
 * Refuses anything outside `grantable`. Only actions that differ from the
 * default are stored, so a later change to a default reaches every company
 * that never touched that row.
 */
export function applyGrid(
  current: Grants | null | undefined,
  submitted: Partial<Record<string, string[]>>
): { grants: Grants; changes: Change[] } | { error: string } {
  const before = effective(current);
  const grants: Grants = {};
  const changes: Change[] = [];
  for (const [key, roles] of Object.entries(submitted)) {
    if (!(key in ACTIONS)) return { error: `Unknown permission: ${key}` };
    if (!Array.isArray(roles) || roles.some((r) => !(GRANTEES as readonly string[]).includes(r))) return { error: "Unknown role" };
    const a = key as Action;
    const bad = roles.find((r) => !def(a).grantable.includes(r as Grantee));
    if (bad) return { error: `${def(a).label} can't be given to ${ROLE_LABEL[bad as Grantee]}.` };
  }
  for (const a of ACTION_KEYS) {
    const next = submitted[a] ? GRANTEES.filter((g) => submitted[a]!.includes(g)) : before[a];
    for (const g of GRANTEES) {
      const was = before[a].includes(g);
      const now = next.includes(g);
      if (was !== now) changes.push({ action: a, role: g, allowed: now });
    }
    const defaults = GRANTEES.filter((g) => def(a).defaults.includes(g));
    if (next.join() !== defaults.join()) grants[a] = next;
  }
  return { grants, changes };
}

export const ROLE_LABEL: Record<Role, string> = { ADMIN: "Admin", HR: "HR", TEAM_LEAD: "Team lead", EMPLOYEE: "Employee" };
