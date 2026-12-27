import { cleanCode, isEmail, isResetCode, isStrongPassword } from '../password';

describe('password rules', () => {
  it('matches the Supabase Auth policy', () => {
    expect(isStrongPassword('Abcdefg1')).toBe(true);
    expect(isStrongPassword('Abcdef1')).toBe(false); // 7 characters
    expect(isStrongPassword('abcdefg1')).toBe(false); // no upper case
    expect(isStrongPassword('ABCDEFG1')).toBe(false); // no lower case
    expect(isStrongPassword('Abcdefgh')).toBe(false); // no digit
  });
  it('checks emails loosely', () => {
    expect(isEmail(' teacher@school.edu.ph ')).toBe(true);
    expect(isEmail('teacher@school')).toBe(false);
  });
  it('accepts a 6-digit code, ignoring spaces', () => {
    expect(isResetCode('123 456')).toBe(true);
    expect(cleanCode(' 123 456 ')).toBe('123456');
    expect(isResetCode('12345')).toBe(false);
    expect(isResetCode('12345678')).toBe(true);
    expect(isResetCode('12345a')).toBe(false);
  });
});
