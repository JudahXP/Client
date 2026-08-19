export type Page = 'home' | 'browser' | 'servers' | 'instances' | 'instance' | 'account' | 'skins' | 'capes' | 'logs';

export type Instance = {
  id: string;
  name: string;
  minecraft_version: string;
  loader: string;
  path: string;
  created_at: string;
  ram_mb?: number;
  playtime_seconds?: number;
  last_played_at?: string | null;
};

export type LauncherState = {
  app_dir: string;
  instances_dir: string;
  platform: string;
  arch: string;
};

export type MinecraftVersion = {
  id: string;
  version_type: string;
  url: string;
  release_time: string;
};

export type AccountState = {
  logged_in: boolean;
  username?: string | null;
  uuid?: string | null;
  skin_url?: string | null;
  note: string;
};

export type LauncherAccount = {
  username: string;
  uuid: string;
  skin_url?: string | null;
  active: boolean;
};

export type SkinEntry = {
  id: string;
  name: string;
  file_name: string;
  path: string;
  model: 'classic' | 'slim';
  size_bytes: number;
  data_url?: string | null;
};

export type AuthStart = {
  login_url: string;
  verification_uri: string;
  user_code: string;
  expires_in: number;
  device_code_note: string;
};

export type RuntimeReport = {
  instance_id: string;
  minecraft_version: string;
  loader: string;
  installed_files: string[];
  notes: string[];
};

export type LaunchPlan = {
  instance_id: string;
  instance_path: string;
  ram_mb: number;
  java_hint?: string | null;
  command_preview: string[];
  notes: string[];
};

export type ModrinthProject = {
  project_id: string;
  slug: string;
  title: string;
  description: string;
  project_type: string;
  downloads: number;
  follows: number;
  icon_url?: string | null;
  author?: string | null;
  versions?: string[];
  categories?: string[];
};

export type InstallReport = {
  project_id: string;
  target_folder: string;
  installed: string[];
  skipped: string[];
  notes: string[];
};

export type CurseProject = {
  id: number;
  name: string;
  summary?: string | null;
  slug?: string | null;
  download_count?: number | null;
  logo_url?: string | null;
  website_url?: string | null;
};

export type ThemeName = 'codero' | 'aqua' | 'violet' | 'ember' | 'forest' | 'ruby' | 'gold' | 'mono' | 'midnight' | 'ocean' | 'grape' | 'slate';

export type InstanceFileKind = 'mods' | 'resourcepacks' | 'shaderpacks';

export type InstanceFile = {
  name: string;
  kind: InstanceFileKind;
  enabled: boolean;
  size_bytes: number;
  update_paused: boolean;
  icon_url?: string | null;
};

export type CapeEntry = {
  id: string;
  name: string;
  data_url: string;
  favorite: boolean;
  created_at: string;
};


export type ServerEntry = {
  id: string;
  name: string;
  address: string;
  description: string;
  tags: string[];
  region: string;
  online: boolean;
  players_online?: number | null;
  players_max?: number | null;
  version?: string | null;
  icon_url?: string | null;
  source_url: string;
};
