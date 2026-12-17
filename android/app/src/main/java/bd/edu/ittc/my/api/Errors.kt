package bd.edu.ittc.my.api

// The API's error codes (docs/app-api.md) with the app's own English text. The API sends a Bangla
// message too; the app is in English, so it is not shown.

/** "in 15 minutes", "in 40 seconds", or "a little later" when the API did not say. */
private fun later(seconds: Int?): String = when {
    seconds == null || seconds <= 0 -> "a little later"
    seconds < 90 -> "in $seconds seconds"
    else -> "in ${(seconds + 59) / 60} minutes"
}

/** What to show the student for an error [code] from the API. */
fun errorText(code: String, retryAfter: Int? = null): String = when (code) {
    NO_NETWORK -> "No internet connection. Check your connection and try again."
    "invalid_request", "method_not_allowed" -> "Something is out of date. Please update the app."
    "invalid_phone" -> "Enter a Bangladeshi mobile number, like 01XXXXXXXXX."
    "invalid_code" -> "That code is wrong or has expired. Ask for a new code."
    "too_many_requests" -> "Too many tries. Try again ${later(retryAfter)}."
    "not_registered" -> "No student was found for this number. Use the number you gave the office."
    "unauthorized" -> "Please sign in again."
    "not_found" -> "Not found."
    "unavailable" -> "The server is having trouble. Try again a little later."
    "otp_login_off" -> "Sign-in with an SMS code is off. Sign in with your roll number and password."
    "password_login_off" -> "Sign-in with a password is off. Sign in with an SMS code."
    "invalid_login" -> "The roll number or password is not right."
    "account_locked" -> "Too many wrong passwords. Try again ${later(retryAfter)}."
    "wrong_password" -> "Your current password is not right."
    "weak_password" -> "Use at least 8 characters, and not your roll number."
    "same_password" -> "The new password must be different from the old one."
    "password_change_required" -> "First choose your own password."
    "online_disabled" -> "Online payment is off right now. Please pay at the office."
    "invalid_amount" -> "The amount is not right."
    "amount_exceeds_due" -> "You cannot pay more than what is due."
    "installment_not_due" -> "Nothing is due on this installment now."
    "partial_not_allowed" -> "Pay the whole installment or everything due at once."
    "amount_too_small" -> "Pay at least Tk 10 online."
    "amount_too_large" -> "You cannot pay more than Tk 5,00,000 at once."
    "too_many_attempts" -> "Too many tries. Try again in an hour."
    "gateway_error" -> "The payment page could not be opened. Try again a little later."
    "unreadable" -> "The server's answer could not be read. Please update the app."
    else -> "Something went wrong. Try again a little later."
}
