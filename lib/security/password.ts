import bcrypt from "bcryptjs";
import { BCRYPT_COST } from "./constants";

/**
 * Curated list of common/weak 10+ character passwords rejected at signup.
 */
const COMMON_PASSWORDS = new Set([
  "1234567890",
  "0123456789",
  "12345678901",
  "123456789012",
  "0987654321",
  "password12",
  "password123",
  "password1234",
  "password123!",
  "passw0rd123",
  "qwerty1234",
  "qwerty12345",
  "qwertyuiop",
  "qwertyuiop1",
  "admin12345",
  "admin123456",
  "administrator",
  "letmein123",
  "letmein1234",
  "welcome123",
  "welcome1234",
  "iloveyou12",
  "iloveyou123",
  "changeme12",
  "changeme123",
  "abc1234567",
  "abcdefghij",
  "1q2w3e4r5t",
  "1qaz2wsx3edc",
  "qazwsxedcrfv",
  "campusconnect",
  "university",
  "university1",
  "bangladesh",
  "bangladesh1",
  "football12",
  "basketball",
  "sunshine12",
  "trustno123",
  "dragon1234",
  "monkey1234",
  "shadow1234",
  "master1234",
  "superman12",
  "access1234",
  "student123",
  "student1234",
  "organizer1",
  "p@ssword12",
  "p@ssword123",
]);

const SEQUENTIAL_ASC = "0123456789abcdefghijklmnopqrstuvwxyz";
const SEQUENTIAL_DESC = "9876543210zyxwvutsrqponmlkjihgfedcba";

export function isCommonPassword(password: string): boolean {
  const normalized = password.trim().toLowerCase();
  if (COMMON_PASSWORDS.has(normalized)) {
    return true;
  }
  // Reject all-identical characters (e.g., "aaaaaaaaaa")
  if (/^(.)\1+$/.test(normalized)) {
    return true;
  }
  // Reject pure keyboard/alphanumeric sequences of 10+ characters
  if (
    normalized.length >= 10 &&
    (SEQUENTIAL_ASC.includes(normalized) || SEQUENTIAL_DESC.includes(normalized))
  ) {
    return true;
  }
  return false;
}

// Precomputed valid bcrypt cost-12 hash used when user email is not found
// to equalize login verification timing without leaking account existence.
const DUMMY_BCRYPT_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKcEe.W0fQ2f1T9tE6B2z5d7cJ8u4oQ1xL2eG";

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(
  password: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

export async function verifyDummyPassword(password: string): Promise<void> {
  await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
}
