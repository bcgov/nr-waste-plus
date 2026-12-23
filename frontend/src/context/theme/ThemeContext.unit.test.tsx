import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { waitFor } from '@testing-library/dom';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { describe, it, expect, vi, type Mock, beforeEach } from 'vitest';

import { queryKeys } from '@/config/react-query/queryKeys';
import { makeTestQueryClient } from '@/config/tests/renderWithApp';
import AnnouncerProvider from '@/context/announcer/AnnouncerProvider';
import { AuthContext } from '@/context/auth/AuthContext';
import { PreferenceProvider } from '@/context/preference/PreferenceProvider';
import { usePreference } from '@/context/preference/usePreference';
import APIs from '@/services/APIs';
import { type FamLoginUser } from '@/types/auth.types';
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

// Read-only observer on the preference query (never fetches) that renders whether the
// latest fetch failed, so a test can wait for a failed refetch to reach the DOM.
const RefetchErrorProbe = () => {
  const { isError } = useQuery({
    queryKey: queryKeys.preference.userPreference(undefined),
    queryFn: () => APIs.user.getUserPreferences(),
    enabled: false,
  });
  return <span data-testid="refetch-error">{String(isError)}</span>;
};

// Renders the preference query's loaded flag so a test can wait for an account switch
// to reach the loading state before asserting which theme is on screen.
const LoadedProbe = () => {
  const { isLoaded } = usePreference();
  return <span data-testid="preference-loaded">{String(isLoaded)}</span>;
};

// Stands in for AuthProvider with a user that can be swapped, which moves the
// preference query to a new key and is what an account switch does in the app.
const SwitchableAuth = ({ children }: { children: ReactNode }) => {
  const [userName, setUserName] = useState('user-a');
  const auth = {
    user: { userName } as FamLoginUser,
    isLoggedIn: true,
    isLoading: false,
    login: () => {},
    logout: () => {},
    userToken: () => undefined,
    getClients: () => [],
  };
  return (
    <AuthContext.Provider value={auth}>
      <button onClick={() => setUserName('user-b')}>Switch account</button>
      {children}
    </AuthContext.Provider>
  );
};

// Renders ThemeProvider over PreferenceProvider under a swappable auth user, so a test
// can drive an account switch through the preference query key the way the app does.
const renderSwitchableAuth = () => {
  const qc = makeTestQueryClient();
  render(
    <AnnouncerProvider>
      <QueryClientProvider client={qc}>
        <SwitchableAuth>
          <PreferenceProvider>
            <ThemeProvider>
              <TestComponent />
              <LoadedProbe />
            </ThemeProvider>
          </PreferenceProvider>
        </SwitchableAuth>
      </QueryClientProvider>
    </AnnouncerProvider>,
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

  it('keeps the user toggle when a background refetch fails after load', async () => {
    const user = userEvent.setup();
    (APIs.user.getUserPreferences as Mock).mockResolvedValueOnce({ theme: 'g10' });
    (APIs.user.updateUserPreferences as Mock).mockResolvedValue({});
    const qc = makeTestQueryClient();
    render(
      <AnnouncerProvider>
        <QueryClientProvider client={qc}>
          <PreferenceProvider>
            <ThemeProvider>
              <TestComponent />
            </ThemeProvider>
          </PreferenceProvider>
          <RefetchErrorProbe />
        </QueryClientProvider>
      </AnnouncerProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g10');
    });

    await user.click(screen.getByText('Toggle'));
    expect(screen.getByTestId('theme-value').textContent).toBe('g100');

    (APIs.user.getUserPreferences as Mock).mockRejectedValueOnce(new Error('network down'));
    await act(async () => {
      await qc.refetchQueries({ queryKey: ['preference'] });
    });
    await waitFor(() => {
      expect(screen.getByTestId('refetch-error').textContent).toBe('true');
    });

    expect(APIs.user.getUserPreferences).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('theme-value').textContent).toBe('g100');
    expect(document.documentElement.dataset.carbonTheme).toBe('g100');
  });

  it('reverts to the loading fallback while a new account loads its preferences', async () => {
    const user = userEvent.setup();
    (APIs.user.getUserPreferences as Mock).mockResolvedValueOnce({ theme: 'g100' });
    (APIs.user.updateUserPreferences as Mock).mockResolvedValue({});
    renderSwitchableAuth();
    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g100');
    });

    // The incoming account's record is still in flight, which is the window where the
    // outgoing user's dark theme used to stay painted.
    (APIs.user.getUserPreferences as Mock).mockReturnValue(new Promise(() => {}));
    await user.click(screen.getByText('Switch account'));

    await waitFor(() => {
      expect(screen.getByTestId('preference-loaded').textContent).toBe('false');
    });
    expect(screen.getByTestId('theme-value').textContent).toBe('g10');
    expect(document.documentElement.dataset.carbonTheme).toBe('g10');
  });

  it('does not let a theme set during an account switch survive hydration', async () => {
    const user = userEvent.setup();
    let settleIncoming: ((preference: { theme: string }) => void) | undefined;
    (APIs.user.getUserPreferences as Mock)
      .mockResolvedValueOnce({ theme: 'g10' })
      .mockImplementationOnce(
        () =>
          new Promise<{ theme: string }>((resolve) => {
            settleIncoming = resolve;
          }),
      );
    (APIs.user.updateUserPreferences as Mock).mockResolvedValue({});
    renderSwitchableAuth();
    await waitFor(() => {
      expect(screen.getByTestId('preference-loaded').textContent).toBe('true');
    });

    await user.click(screen.getByText('Switch account'));
    await waitFor(() => {
      expect(screen.getByTestId('preference-loaded').textContent).toBe('false');
    });

    // These two only show that the override is not painted, which the activeTheme
    // fallback alone already guarantees. The guard's real subject is the next block.
    await user.click(screen.getByText('Set g100'));
    expect(screen.getByTestId('theme-value').textContent).toBe('g10');
    expect(document.documentElement.dataset.carbonTheme).toBe('g10');

    // Without the guard the call above latches an invisible override, and hydration ends
    // on g100 instead of the incoming account's own g90.
    await act(async () => {
      settleIncoming?.({ theme: 'g90' });
    });
    await waitFor(() => {
      expect(screen.getByTestId('theme-value').textContent).toBe('g90');
    });
    expect(document.documentElement.dataset.carbonTheme).toBe('g90');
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
