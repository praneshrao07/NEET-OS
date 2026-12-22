import React, { createContext, useContext, useState, useEffect } from 'react';
import type { ThemeId, ThemeConfig } from '../types/theme';
import { THEMES } from '../types/theme';

import { StatusBar, Style } from '@capacitor/status-bar';
import { StorageService, STORAGE_KEYS } from '../services/storage';
import { isNativeCapacitor } from '../utils/platform';

interface ThemeContextType {
  themeId: ThemeId;
  theme: ThemeConfig;
  setTheme: (id: ThemeId) => void;
  availableThemes: ThemeConfig[];
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = STORAGE_KEYS.THEME;

export function applyThemeVariables(theme: ThemeConfig) {
  const root = document.documentElement;
  root.style.setProperty('--bg-primary', theme.bgPrimary);
  root.style.setProperty('--bg-panel', theme.bgPanel);
  root.style.setProperty('--bg-header', theme.bgHeader);
  root.style.setProperty('--bg-sidebar', theme.bgSidebar);
  root.style.setProperty('--accent-primary', theme.accentPrimary);
  root.style.setProperty('--accent-glow', theme.accentGlow);
  root.style.setProperty('--accent-secondary', theme.accentSecondary);
  root.style.setProperty('--accent-rgb', theme.accentRgb);
  root.style.setProperty('--glow-rgb', theme.glowRgb);
  root.style.setProperty('--border-panel', theme.borderPanel);

  // Sync mobile browser / WebView theme-color meta tag
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute('content', theme.bgHeader);
  }

  // Sync native Android system bar style (light icons on dark luxury backgrounds)
  if (isNativeCapacitor()) {
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    StatusBar.setBackgroundColor({ color: theme.bgHeader }).catch(() => {});
  }
}

export const ThemeProvider: React.FC<{ children: React.ReactNode; initialThemeId?: ThemeId }> = ({
  children,
  initialThemeId,
}) => {
  const [themeId, setThemeId] = useState<ThemeId>(() => {
    if (initialThemeId && THEMES[initialThemeId]) {
      return initialThemeId;
    }
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemeId | null;
      if (saved && THEMES[saved]) {
        return saved;
      }
    } catch {
      // Ignore storage read errors during boot
    }
    return 'electric-blue';
  });

  const activeTheme = THEMES[themeId] || THEMES['electric-blue'];

  useEffect(() => {
    applyThemeVariables(activeTheme);
    void StorageService.saveTheme(themeId);
  }, [themeId, activeTheme]);

  const handleSetTheme = (newId: ThemeId) => {
    if (THEMES[newId]) {
      setThemeId(newId);
    }
  };

  return (
    <ThemeContext.Provider
      value={{
        themeId,
        theme: activeTheme,
        setTheme: handleSetTheme,
        availableThemes: Object.values(THEMES),
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
