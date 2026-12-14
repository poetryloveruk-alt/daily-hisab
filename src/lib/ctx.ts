import type { Dict } from './i18n';
import type { Lang, Page, Profile } from '../types';

export interface Ctx {
  t: Dict;
  lang: Lang;
  setLang: (l: Lang) => void;
  currency: string;
  profile: Profile | null;
  setProfile: (p: Profile) => void;
  userId: string;
  go: (p: Page) => void;
  refreshBadges: () => void;
}
