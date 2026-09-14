import type { EditableCreatorField } from "../../creatorData";
import type { CreatorRow } from "../../types";

export type CreatorStatusOption = {
  value: string;
  label: string;
};

export type CreatorDatabaseRowView = {
  row: CreatorRow;
  displayName: string;
  archived: boolean;
  /** Archived at the end of a round without delivering — shown in red. */
  roundIncomplete: boolean;
  canRestore: boolean;
  /**
   * Products this creator can be moved to: the campaigns configured for the
   * row's own store. The cell is a picker rather than a text box because a
   * typed name that matches no campaign used to create a phantom product with
   * no filming requirements behind it.
   */
  productOptions: string[];
  /**
   * Channels reachable on this row's campaign platform. Free text left an
   * imported row saying "TikTok DM" long after its campaign moved to
   * Instagram — a channel the generator will not send on.
   */
  channelOptions: string[];
  duplicate: {
    possibleDuplicate: boolean;
    multiSample: boolean;
    crossStoreCreator: boolean;
  };
  /**
   * What the 负责人 cell should say when the row points at somebody who is no
   * longer on the team, or at a name that came off a spreadsheet and matched
   * nobody. Empty when the current options already cover the row.
   */
  assigneeMissingLabel: string;
};

export type TeamMemberOption = {
  id: string;
  name: string;
};

export type PendingDuplicateView = {
  draft: CreatorRow;
  existing: CreatorRow;
} | null;

export type CreatorDatabaseData = {
  rows: CreatorDatabaseRowView[];
  exportableRowCount: number;
  statusOptions: CreatorStatusOption[];
  productTotalCount: number;
  archivedProductCount: number;
  archivedSearchMatchCount: number;
  defaultStoreName: string;
  /** Active team members, for the 负责人 cell and the bulk assign control. */
  memberOptions: TeamMemberOption[];
  canAssign: boolean;
  canEditCreators: boolean;
  canImportExport: boolean;
  canArchiveCreators: boolean;
};

export type CreatorDatabaseUiState = {
  search: string;
  statusFilter: string;
  creatorTypeFilter: string;
  followerFilter: string;
  avgViewsFilter: string;
  gmvFilter: string;
  selectedIds: string[];
  showArchivedCollaborations: boolean;
  bulkStatus: string;
  assigneeFilter: string;
  bulkAssigneeId: string;
  fileName: string;
  importSummary: string;
  error: string;
  pendingDuplicate: PendingDuplicateView;
};

export type CreatorDatabaseActions = {
  setSearch: (value: string) => void;
  setStatusFilter: (value: string) => void;
  setCreatorTypeFilter: (value: string) => void;
  setFollowerFilter: (value: string) => void;
  setAvgViewsFilter: (value: string) => void;
  setGmvFilter: (value: string) => void;
  setShowArchivedCollaborations: (value: boolean) => void;
  setBulkStatus: (value: string) => void;
  setAssigneeFilter: (value: string) => void;
  setBulkAssigneeId: (value: string) => void;
  assignRow: (rowId: string, memberId: string) => void;
  bulkAssign: () => void;
  toggleSelected: (rowId: string) => void;
  toggleSelectAll: (checked: boolean) => void;
  updateRow: (
    rowId: string,
    field: EditableCreatorField,
    value: string,
  ) => void;
  bulkCopyOutreach: () => void;
  bulkUpdateStatus: () => void;
  copyOutreach: (rowId: string) => void;
  archiveCreator: (rowId: string) => void;
  restoreCreator: (rowId: string) => void;
  importFile: (file: File | undefined) => void | Promise<void>;
  exportCsv: () => void;
  addCreator: () => void;
  continueDuplicate: () => void;
  copyDuplicateBase: () => void;
  cancelDuplicate: () => void;
};

export type CreatorDatabasePageProps = {
  data: CreatorDatabaseData;
  uiState: CreatorDatabaseUiState;
  actions: CreatorDatabaseActions;
};
