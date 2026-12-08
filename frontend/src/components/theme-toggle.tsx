'use client';

import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTheme } from 'next-themes';

interface ThemeToggleProps extends React.HTMLAttributes<HTMLButtonElement> {}

export function ThemeToggle({ className, ...props }: ThemeToggleProps) {
  const { setTheme, theme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  // Prevent hydration mismatch
  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <button className={cn("p-1.5 sm:p-2 rounded-lg hover:bg-accent transition-colors flex items-center justify-center shrink-0", className)}>
        <Sun className="h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5" />
      </button>
    );
  }

  return (
    <button
      onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
      className={cn("p-1.5 sm:p-2 rounded-lg hover:bg-accent transition-colors flex items-center justify-center shrink-0", className)}
      aria-label="Toggle theme"
    >
      {theme === 'light' ? (
        <Moon className="h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5" />
      ) : (
        <Sun className="h-3.5 w-3.5 sm:h-4 sm:w-4 md:h-5 md:w-5" />
      )}
    </button>
  );
}
