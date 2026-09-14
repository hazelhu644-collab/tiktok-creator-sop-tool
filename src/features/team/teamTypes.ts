import type { Entitlement } from "../../entitlement";
import type { SeatUsage, TeamPermissionId, TeamRole } from "../../team";

export type TeamMemberView = {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  roleLabel: string;
  /** True for the member this browser is currently acting as. */
  isCurrent: boolean;
  /** Which permissions are ticked. The owner shows every box, ticked and locked. */
  permissions: TeamPermissionId[];
  /** How many creators are assigned to them right now. */
  assignedCount: number;
};

export type TeamPermissionView = {
  id: TeamPermissionId;
  label: string;
  helper: string;
};

export type TeamData = {
  teamName: string;
  members: TeamMemberView[];
  /** The permissions a member can be given — owner-only ones are not here. */
  assignablePermissions: TeamPermissionView[];
  entitlement: Entitlement;
  planLabel: string;
  seats: SeatUsage;
  /** Whether the person at this browser may add, remove, and grant. */
  canManageMembers: boolean;
  unassignedCount: number;
};

export type TeamUiState = {
  newMemberName: string;
  newMemberEmail: string;
  error: string;
};

export type TeamActions = {
  setNewMemberName: (value: string) => void;
  setNewMemberEmail: (value: string) => void;
  addMember: () => void;
  removeMember: (memberId: string) => void;
  togglePermission: (memberId: string, permission: TeamPermissionId) => void;
  renameMember: (memberId: string, name: string) => void;
  setCurrentMember: (memberId: string) => void;
};

export type TeamPageProps = {
  data: TeamData;
  uiState: TeamUiState;
  actions: TeamActions;
};
