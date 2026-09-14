import type { CampaignSettingsPageProps } from "../campaigns/campaignSettingsTypes";
import type { ThemePreference } from "../../theme";

export type SettingsPromptHelperField =
  | "sellingPoints"
  | "videoCount"
  | "durationRequirement"
  | "targetSceneOrAudience"
  | "mustShowShots"
  | "avoidShots"
  | "referenceLinks";

export type SettingsPromptHelperForm = Record<
  SettingsPromptHelperField,
  string
>;

export type SettingsData = {
  campaignSettingsProps: CampaignSettingsPageProps;
  generatedPrompt: string;
  promptCopyStatus: string;
  theme: ThemePreference;
  /**
   * Whether this member may change the product settings and clear the local
   * data. The screens are hidden rather than disabled — a form of somebody
   * else's commercial terms, greyed out, is just noise on their screen.
   */
  canManageCampaigns: boolean;
  canClearData: boolean;
};

export type SettingsUiState = {
  promptHelperOpen: boolean;
  promptHelperForm: SettingsPromptHelperForm;
};

export type SettingsActions = {
  togglePromptHelper: () => void;
  updatePromptHelperField: (
    field: SettingsPromptHelperField,
    value: string,
  ) => void;
  generatePrompt: () => void;
  copyPrompt: () => void;
  clearLocalCreatorData: () => void;
  setTheme: (preference: ThemePreference) => void;
};

export type SettingsPageProps = {
  data: SettingsData;
  uiState: SettingsUiState;
  actions: SettingsActions;
};
