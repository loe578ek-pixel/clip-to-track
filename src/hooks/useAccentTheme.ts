import { useEffect, useState } from 'react';
import { Preferences } from '@capacitor/preferences';
import { toast } from 'sonner';

export type AccentTheme = 'blue' | 'pink' | 'purple' | 'red' | 'orange';

export const ACCENT_THEMES: Array<{ id: AccentTheme; label: string; themeColor: string }> = [
  { id: 'blue', label: 'Blue', themeColor: '#1905C8' },
  { id: 'pink', label: 'Pink', themeColor: '#B51D72' },
  { id: 'purple', label: 'Purple', themeColor: '#7020C8' },
  { id: 'red', label: 'Red', themeColor: '#C81E2B' },
  { id: 'orange', label: 'Orange', themeColor: '#B84A0B' },
];

const KEY = 'tkplaylist-accent-theme';
const isAccentTheme = (value: string | null): value is AccentTheme =>
  ACCENT_THEMES.some(theme => theme.id === value);

export function useAccentTheme() {
  const [accentTheme, setAccentTheme] = useState<AccentTheme>('blue');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Preferences.get({ key: KEY }).then(({ value }) => {
      if (cancelled) return;
      if (isAccentTheme(value)) setAccentTheme(value);
      setReady(true);
    }).catch(() => {
      if (!cancelled) setReady(true);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.accent = accentTheme;
    const theme = ACCENT_THEMES.find(item => item.id === accentTheme) ?? ACCENT_THEMES[0];
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.themeColor);
    return () => { delete root.dataset.accent; };
  }, [accentTheme]);

  const changeAccentTheme = async (theme: AccentTheme) => {
    if (!ready || theme === accentTheme) return;
    const previous = accentTheme;
    setAccentTheme(theme);
    try {
      await Preferences.set({ key: KEY, value: theme });
    } catch {
      setAccentTheme(previous);
      toast.error('Could not save accent color. Please try again.');
    }
  };

  return { accentTheme, changeAccentTheme, accentThemeReady: ready };
}
