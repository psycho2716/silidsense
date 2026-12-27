// The project's password rule (Supabase Auth: 8+ characters with lower case, upper case and a digit).
export function isStrongPassword(p: string): boolean {
  return p.length >= 8 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p);
}

export const isEmail = (e: string) => /\S+@\S+\.\S+/.test(e.trim());

/** The code (6 digits; up to 8 if the project setting changes) from the password-reset email (spaces ignored). */
export const cleanCode = (c: string) => c.replace(/\s+/g, '');
export const isResetCode = (c: string) => /^\d{6,8}$/.test(cleanCode(c));
