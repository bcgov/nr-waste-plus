import { QueryClientProvider } from '@tanstack/react-query';
import { waitFor } from '@testing-library/dom';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, type Mock, beforeEach } from 'vitest';

import { makeTestQueryClient } from '@/config/tests/renderWithApp';
import AnnouncerProvider from '@/context/announcer/AnnouncerProvider';
import { PreferenceProvider } from '@/context/preference/PreferenceProvider';
import APIs from '@/services/APIs';
import { CARBON_THEMES } from '@/types/preference.types';

import { ThemeProvider } from './ThemeProvider';
import { useTheme } from './useTheme';

vi.mock('@/services/APIs', () => {
  return {
    default: {
      user: {
        getUserPreferences: vi.fn(),
        updateUserPreferences: vi.fn(),
      },
    },
  };
});

const TestComponent = () => {
  const { theme, setTheme, toggleTheme } = useTheme();
  return (
    <div>
      <span data-testid="theme-value">{theme}</span>
      <button onClick={() => setTheme('g100')}>Set g100</button>
      <button onClick={toggleTheme}>Toggle</button>
    </div>
  );
};

const renderWithProviders = () => {
  const qc = makeTestQueryClient();
  render(
    <AnnouncerProvider>
      <QueryClientProvider client={qc}>
        <PreferenceProvider>
          <ThemeProvider>
            <TestComponent />
          </ThemeProvider>
        </PreferenceProvider>
      </QueryClientProvider>
    </AnnouncerProvider>,
  );
};

describe('ThemeContext', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('provides the default theme', () => {
    (APIs.user.getUserPreferences as Mock).mockResolvedValueOnce({ theme: 'g10' });
    renderWithProviders();
    expect(screen.getByTestId('theme-value').textContent).toBe('g10');
  });

  it('setTheme changes the theme', async () => {
    (APIs.user.getUserPreferences as Mock).mockResolvedValueOnce({ theme: 'g10' });
    renderWithProviders();
    const setThemeButton = screen.getByText('Set g100');
    await userEvent.click(setThemeButton);
    expect(CARBON_THEMES).toContain(screen.getByTestId('theme-value').textContent);
    expect(screen.getByTestId('theme-value').textContent).toBe('g100');
    expect(document.documentElement.dataset.carbonTheme).toBe('g100');
  });

  it('toggleTheme toggles between g10 and g100', async () => {
    const user = userEvent.setup();
    (APIs.user.getUserPreferences as Mock)
      .mockResolvedValueOnce({ theme: 'g10' })
      .mockResolvedValueOnce({ theme: 'g100' })
      .mockResolvedValueOnce({ theme: 'g10' });
    (APIs.user.updateUserPreferences as Mock).mockResolvedValue({});
    renderWithProviders();

    // Default is g10, toggle should set to g100
    await user.click(screen.getByText('Toggle'));
    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g100');
    });
    expect(document.documentElement.dataset.carbonTheme).toBe('g100');

    // Toggle again should set back to g10
    await user.click(screen.getByText('Toggle'));
    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g10');
    });
    expect(document.documentElement.dataset.carbonTheme).toBe('g10');
  });

  it('announces the new mode when the theme is toggled', async () => {
    const user = userEvent.setup();
    (APIs.user.getUserPreferences as Mock).mockResolvedValueOnce({ theme: 'g10' });
    (APIs.user.updateUserPreferences as Mock).mockResolvedValue({});
    renderWithProviders();

    await user.click(screen.getByText('Toggle'));
    await waitFor(() => {
      expect(screen.getByTestId('app-announcer').textContent).toBe('Dark mode enabled');
    });

    await user.click(screen.getByText('Toggle'));
    await waitFor(() => {
      expect(screen.getByTestId('app-announcer').textContent).toBe('Light mode enabled');
    });
  });

  it('does not announce during initial preference hydration', async () => {
    (APIs.user.getUserPreferences as Mock).mockResolvedValueOnce({ theme: 'g100' });
    renderWithProviders();

    // Let the preference query settle, then confirm nothing was announced.
    await waitFor(() => {
      expect(APIs.user.getUserPreferences).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId('app-announcer').textContent).toBe('');
    });
  });

  it('adopts the persisted dark theme once preferences load', async () => {
    (APIs.user.getUserPreferences as Mock).mockResolvedValueOnce({ theme: 'g100' });
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g100');
    });
    expect(document.documentElement.dataset.carbonTheme).toBe('g100');
    expect(screen.getByTestId('app-announcer').textContent).toBe('');
  });

  it('does not clobber a user toggle with a stale preference refetch', async () => {
    const user = userEvent.setup();
    (APIs.user.getUserPreferences as Mock).mockResolvedValue({ theme: 'g100' });
    (APIs.user.updateUserPreferences as Mock).mockResolvedValue({});
    renderWithProviders();

    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g100');
    });
    await user.click(screen.getByText('Toggle'));
    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g10');
    });
    expect(APIs.user.updateUserPreferences).toHaveBeenCalledWith({ theme: 'g10' });
    expect(document.documentElement.dataset.carbonTheme).toBe('g10');
  });

  it('ignores toggleTheme while preferences have not loaded', async () => {
    const user = userEvent.setup();
    // Never-settling GET keeps the preference query in the loading state.
    (APIs.user.getUserPreferences as Mock).mockReturnValue(new Promise(() => {}));
    (APIs.user.updateUserPreferences as Mock).mockResolvedValue({});
    renderWithProviders();

    await user.click(screen.getByText('Toggle'));

    expect(screen.getByTestId('theme-value').textContent).toBe('g10');
    expect(document.documentElement.dataset.carbonTheme).toBe('g10');
    expect(screen.getByTestId('app-announcer').textContent).toBe('');
    expect(APIs.user.updateUserPreferences).not.toHaveBeenCalled();
  });

  it('ignores toggleTheme when the preference GET failed', async () => {
    const user = userEvent.setup();
    (APIs.user.getUserPreferences as Mock).mockRejectedValue(new Error('network down'));
    (APIs.user.updateUserPreferences as Mock).mockResolvedValue({});
    renderWithProviders();

    await waitFor(() => {
      expect(APIs.user.getUserPreferences).toHaveBeenCalled();
    });
    await user.click(screen.getByText('Toggle'));

    expect(screen.getByTestId('theme-value').textContent).toBe('g10');
    expect(screen.getByTestId('app-announcer').textContent).toBe('');
    expect(APIs.user.updateUserPreferences).not.toHaveBeenCalled();
  });

  it('falls back to g10 when the loaded record has no theme', async () => {
    (APIs.user.getUserPreferences as Mock).mockResolvedValueOnce({
      panels: [{ id: 'district' }],
    });
    renderWithProviders();

    await waitFor(() => {
      expect(APIs.user.getUserPreferences).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g10');
    });
    expect(document.documentElement.dataset.carbonTheme).toBe('g10');
    expect(document.documentElement.dataset.carbonTheme).not.toBe('undefined');
  });

  it('throws if useTheme is used outside of ThemeProvider', async () => {
    expect(() => render(<TestComponent />)).toThrow('useTheme must be used within a ThemeProvider');
  });
});
