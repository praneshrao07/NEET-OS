import React from 'react';
import {
  LayoutDashboard,
  BookOpen,
  FileSpreadsheet,
  Settings as SettingsIcon,
} from 'lucide-react';
import type { TabType } from '../types';
import { useTheme } from '../context/ThemeContext';

interface BottomNavProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  dueTodayCount?: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  currentTab,
  onSelectTab,
  dueTodayCount = 0,
}) => {
  const { theme } = useTheme();

  const navItems: {
    id: TabType;
    label: string;
    icon: React.ComponentType<{ className?: string; style?: React.CSSProperties; 'aria-hidden'?: boolean }>;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'syllabus', label: 'Syllabus', icon: BookOpen },
    { id: 'mock-log', label: 'Mock Log', icon: FileSpreadsheet },
    { id: 'settings', label: 'Settings', icon: SettingsIcon },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t backdrop-blur-xl select-none transition-colors duration-200"
      style={{
        backgroundColor: `${theme.bgSidebar}EB`,
        borderColor: `rgba(${theme.accentRgb}, 0.22)`,
        boxShadow: `0 -6px 28px rgba(0, 0, 0, 0.55)`,
        paddingBottom: 'max(0.45rem, env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right, 0px))',
      }}
    >
      <div className="grid grid-cols-4 gap-1 pt-1.5 max-w-lg mx-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[52px] px-1 py-1.5 rounded-xl transition-all duration-200 active:scale-95 cursor-pointer ${
                isActive ? 'font-bold' : 'text-[#8E9AAA]'
              }`}
              style={
                isActive
                  ? {
                      color: theme.accentGlow,
                      backgroundColor: `rgba(${theme.accentRgb}, 0.14)`,
                      border: `1px solid rgba(${theme.accentRgb}, 0.32)`,
                    }
                  : {
                      border: '1px solid transparent',
                    }
              }
            >
              {/* Active top indicator bar so current page is never conveyed by color alone */}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full"
                  style={{
                    backgroundColor: theme.accentGlow,
                    boxShadow: `0 0 8px ${theme.accentPrimary}`,
                  }}
                />
              )}

              <div className="relative flex items-center justify-center">
                <Icon
                  aria-hidden={true}
                  className="w-5 h-5 transition-colors"
                  style={{ color: isActive ? theme.accentGlow : undefined }}
                />
                {item.id === 'syllabus' && dueTodayCount > 0 && (
                  <span
                    className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-mono font-bold leading-none flex items-center justify-center"
                    style={{
                      backgroundColor: theme.accentPrimary,
                      color: '#05070B',
                      boxShadow: `0 0 8px rgba(${theme.accentRgb}, 0.6)`,
                    }}
                    aria-label={`${dueTodayCount} revisions due today`}
                  >
                    {dueTodayCount > 99 ? '99+' : dueTodayCount}
                  </span>
                )}
              </div>

              <span className="text-[10px] tracking-wide leading-none whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
