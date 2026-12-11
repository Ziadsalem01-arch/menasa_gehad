import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getNextTheme,
  getSystemPreferredTheme,
  getThemeScopeKey,
  getThemeStorageKey,
  isValidThemeId,
  loadThemeForScope,
  normalizeStoredThemeId,
  saveThemeForScope,
  THEME_LIST,
  THEME_REGISTRY,
  ThemeScope,
} from './themes';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}

test('theme registry preserves dark and light and registers minimal-monochrome palette', () => {
  assert.equal(THEME_LIST.length, 3);
  assert.deepEqual(
    THEME_LIST.map((t) => t.id),
    ['dark', 'light', 'minimal-monochrome']
  );

  // Dark & Light untouched base canvases
  assert.equal(THEME_REGISTRY.dark.tokens['--bg-main'], '#131314');
  assert.equal(THEME_REGISTRY.light.tokens['--bg-main'], '#F4F6F9');

  // Minimal Monochrome exact monochrome palette
  const mono = THEME_REGISTRY['minimal-monochrome'];
  assert.equal(mono.nameAr, 'الوضع البسيط');
  assert.equal(mono.nameEn, 'Minimal Monochrome');
  assert.equal(mono.tokens['--bg-main'], '#09090B');
  assert.equal(mono.tokens['--bg-secondary'], '#0E0E0E');
  assert.equal(mono.tokens['--surface'], '#181818');
  assert.equal(mono.tokens['--surface-elevated'], '#292929');
  assert.equal(mono.tokens['--border-subtle'], '#242424');
  assert.equal(mono.tokens['--text-primary'], '#FEFEFE');
  assert.equal(mono.tokens['--text-secondary'], '#A0A0A0');
  assert.equal(mono.tokens['--text-muted'], '#777777');
});

test('getNextTheme cycles deterministically across all 3 themes and migrates legacy id', () => {
  assert.equal(getNextTheme('dark'), 'light');
  assert.equal(getNextTheme('light'), 'minimal-monochrome');
  assert.equal(getNextTheme('minimal-monochrome'), 'dark');
  assert.equal(isValidThemeId('minimal-monochrome'), true);
  assert.equal(isValidThemeId('invalid-mode'), false);
  assert.equal(normalizeStoredThemeId('soft-elegant'), 'minimal-monochrome');
});

test('per-user theme storage isolates admin, individual students, and guest', () => {
  const memStorage = createMemoryStorage();
  const prevWindow = (globalThis as { window?: unknown }).window;

  (globalThis as { window: unknown }).window = {
    localStorage: memStorage,
    matchMedia: () => ({ matches: false }),
  };

  try {
    const adminScope: ThemeScope = { role: 'admin' };
    const student1Scope: ThemeScope = { role: 'student', studentId: 'stu-1' };
    const student2Scope: ThemeScope = { role: 'student', studentId: 'stu-2' };
    const guestScope: ThemeScope = { role: 'guest' };

    assert.notEqual(getThemeStorageKey(adminScope), getThemeStorageKey(student1Scope));
    assert.notEqual(getThemeStorageKey(student1Scope), getThemeStorageKey(student2Scope));
    assert.equal(getThemeScopeKey(adminScope), 'admin');
    assert.equal(getThemeScopeKey(student1Scope), 'student:stu-1');

    // Admin picks Minimal Monochrome
    saveThemeForScope(adminScope, 'minimal-monochrome');
    // Student 1 picks Light
    saveThemeForScope(student1Scope, 'light');
    // Student 2 picks Dark
    saveThemeForScope(student2Scope, 'dark');
    // Guest remains unset -> falls back to system preference
    assert.equal(loadThemeForScope(adminScope).theme, 'minimal-monochrome');
    assert.equal(loadThemeForScope(adminScope).isExplicit, true);

    assert.equal(loadThemeForScope(student1Scope).theme, 'light');
    assert.equal(loadThemeForScope(student2Scope).theme, 'dark');

    assert.equal(loadThemeForScope(guestScope).theme, 'dark');
    assert.equal(loadThemeForScope(guestScope).isExplicit, false);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('falls back to system prefers-color-scheme when stored value is absent or invalid', () => {
  const memStorage = createMemoryStorage();
  const prevWindow = (globalThis as { window?: unknown }).window;

  (globalThis as { window: unknown }).window = {
    localStorage: memStorage,
    matchMedia: (query: string) => ({
      matches: query === '(prefers-color-scheme: light)',
    }),
  };

  try {
    assert.equal(getSystemPreferredTheme(), 'light');

    const studentScope: ThemeScope = { role: 'student', studentId: 'stu-new' };
    memStorage.setItem(getThemeStorageKey(studentScope), 'corrupted-theme');
    const loaded = loadThemeForScope(studentScope);
    assert.equal(loaded.theme, 'light');
    assert.equal(loaded.isExplicit, false);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});
