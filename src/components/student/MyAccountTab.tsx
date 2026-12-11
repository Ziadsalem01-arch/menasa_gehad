import React from 'react';
import { ThemeId } from '../../theme/themes';
import {
  AccountSectionTarget,
  StudentHomePayload,
  StudentNotificationsConfig,
  StudentSettingsPayload,
} from '../../types/platform';
import { SettingsTab } from './SettingsTab';

interface MyAccountTabProps {
  settingsData: StudentSettingsPayload;
  ranking?: StudentHomePayload['ranking'] | null;
  sectionTrigger?: { target: AccountSectionTarget; nonce: number } | null;
  theme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onUpdateProfile: (payload: {
    name?: string;
    gov?: string;
    whatsapp?: string;
    notifications?: StudentNotificationsConfig;
  }) => Promise<void>;
  onRedeemCode: (code: string) => Promise<void>;
  onOpenVodafone: (label: string) => void;
  onLogout: () => void;
  onShowToast?: (msg: string, variant?: 'success' | 'warning' | 'error') => void;
}

export const MyAccountTab: React.FC<MyAccountTabProps> = ({
  settingsData,
  ranking,
  sectionTrigger,
  theme,
  onSelectTheme,
  onUpdateProfile,
  onRedeemCode,
  onOpenVodafone,
  onLogout,
  onShowToast,
}) => {
  return (
    <SettingsTab
      data={settingsData}
      ranking={ranking}
      sectionTrigger={sectionTrigger}
      theme={theme}
      onSelectTheme={onSelectTheme}
      onUpdateProfile={onUpdateProfile}
      onRedeemCode={onRedeemCode}
      onOpenVodafone={onOpenVodafone}
      onLogout={onLogout}
      onShowToast={onShowToast}
    />
  );
};
