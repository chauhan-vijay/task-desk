import { invokeIpc } from './ipc';

export interface AppHealth {
  status: string;
  dbReady: boolean;
  schemaVersion: number;
  dbPath: string;
  startupMs: number;
}

export interface SettingDto {
  key: string;
  value: string;
}

export function getAppHealth(): Promise<AppHealth> {
  return invokeIpc<AppHealth>('get_app_health');
}

export function getSetting(key: string): Promise<SettingDto | null> {
  return invokeIpc<SettingDto | null>('get_setting', { key });
}

export function setSetting(key: string, value: string): Promise<SettingDto> {
  return invokeIpc<SettingDto>('set_setting', { key, value });
}
