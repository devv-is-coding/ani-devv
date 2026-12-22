export const MIN_PASSWORD = 8;

/** Supabase error codes as plain instructions. */
const MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match an account.",
  email_not_confirmed: "Confirm your email first. The link is in the message we sent you.",
  user_already_exists: "There is already an account with this email. Sign in instead.",
  email_exists: "There is already an account with this email. Sign in instead.",
  weak_password: "That password is too easy to guess. Try a longer one.",
  same_password: "That is already your password.",
  signup_disabled: "New accounts are closed right now.",
  email_address_invalid: "That email address isn't accepted. Check it for mistakes.",
  over_email_send_rate_limit: "Too many emails were sent. Wait a few minutes and try again.",
  over_request_rate_limit: "Too many tries. Wait a few minutes and try again.",
  captcha_failed:
    "We couldn't confirm that you're not a bot. Finish the check above the button and try again. If there is none, turn off your ad blocker for this page and reload it.",
  session_expired: "You were signed out. Sign in again.",
  reauthentication_needed: "Sign out, sign in again, then change your password.",
};

export const authMessage = (error: { code?: string }): string =>
  MESSAGES[error.code ?? ""] ?? "That didn't work. Check your connection and try again.";
