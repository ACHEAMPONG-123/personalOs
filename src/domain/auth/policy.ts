export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 256;
export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_WINDOW_MINUTES = 15;

/**
 * Normalizes an email address for consistent single-owner lookup.
 * Time complexity: O(n) where n = email length.
 * Space complexity: O(n).
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Validates owner password policy (length-first, no arbitrary legacy rules).
 * Time complexity: O(n) where n = password length.
 * Space complexity: O(1).
 */
export function validatePasswordStrength(password: string): {
  valid: boolean;
  reason?: string;
} {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      reason: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      reason: `Password must be at most ${MAX_PASSWORD_LENGTH} characters long.`,
    };
  }
  return { valid: true };
}

/**
 * Evaluates whether recent failed login attempts trigger rate-limit lockout.
 * Time complexity: O(1).
 * Space complexity: O(1).
 */
export function isLoginRateLimited(
  failedCountInWindow: number,
  maxAttempts: number = LOGIN_MAX_FAILED_ATTEMPTS,
): boolean {
  return failedCountInWindow >= maxAttempts;
}

/**
 * Checks whether a session's last re-authentication timestamp is still fresh
 * for sensitive operations (e.g., full export, OAuth disconnect, password change).
 * Time complexity: O(1).
 * Space complexity: O(1).
 */
export function isReauthFresh(
  lastReauthAt: Date | null,
  now: Date,
  windowMinutes: number,
): boolean {
  if (!lastReauthAt) return false;
  const elapsedMs = now.getTime() - lastReauthAt.getTime();
  return elapsedMs >= 0 && elapsedMs <= windowMinutes * 60_000;
}
