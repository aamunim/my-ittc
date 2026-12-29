package bd.edu.ittc.my.api

import bd.edu.ittc.my.util.say

// The API's error codes (docs/app-api.md) with the app's own text, in the app's language. The API's
// Bangla message is not shown.

/** "in 15 minutes", "in 40 seconds", or "a little later" when the API did not say. */
private fun later(seconds: Int?): String = when {
    seconds == null || seconds <= 0 -> say("a little later")
    seconds < 90 -> say("in {0} seconds", seconds)
    else -> say("in {0} minutes", (seconds + 59) / 60)
}

/** What to show the student for an error [code] from the API. */
fun errorText(code: String, retryAfter: Int? = null): String = when (code) {
    NO_NETWORK -> say("No internet connection. Check your connection and try again.")
    "invalid_request", "method_not_allowed" -> say("Something is out of date. Please update the app.")
    "invalid_phone" -> say("Enter a Bangladeshi mobile number, like 01XXXXXXXXX.")
    "invalid_code" -> say("That code is wrong or has expired. Ask for a new code.")
    "too_many_requests" -> say("Too many tries. Try again {0}.", later(retryAfter))
    "not_registered" -> say("No student was found for this number. Use the number you gave the office.")
    "unauthorized" -> say("Please sign in again.")
    "not_found" -> say("Not found.")
    "unavailable" -> say("The server is having trouble. Try again a little later.")
    "otp_login_off" -> say("Sign-in with an SMS code is off. Sign in with your roll number and password.")
    "password_login_off" -> say("Sign-in with a password is off. Sign in with an SMS code.")
    "invalid_login" -> say("The roll number or password is not right.")
    "account_locked" -> say("Too many wrong passwords. Try again {0}.", later(retryAfter))
    "wrong_password" -> say("Your current password is not right.")
    "weak_password" -> say("Use at least 8 characters, and not your roll number.")
    "same_password" -> say("The new password must be different from the old one.")
    "password_change_required" -> say("First choose your own password.")
    "invalid_principal_login" -> say("The email, number or password is not right.")
    "not_principal" -> say("This sign-in no longer opens staff attendance. Ask the office.")
    "invalid_day" -> say("These days cannot be used. Choose others.")
    "invalid_time" -> say("The time of leaving must be after the time of coming.")
    "push_off" -> say("News at once is not set up yet. This phone still asks every 15 minutes.")
    "time_ahead" -> say("This time has not come yet.")
    "invalid_name" -> say("Write a name, not too long.")
    "reason_needed" -> say("Write why.")
    "no_working_day" -> say("There is no working day among these.")
    "phone_needed" -> say("Write their mobile number first. They sign in with it.")
    "phone_taken" -> say("Someone else signs in with this mobile number.")
    "already_asked" -> say("You have asked for these days already.")
    "already_answered" -> say("This was answered already.")
    "title_needed" -> say("Write what the task is.")
    "task_sent" -> say("This task was sent already.")
    "not_ticked" -> say("Tick everything first.")
    "photo_needed" -> say("Add a photo to send it.")
    "photos_full" -> say("No more photos can be added to this task.")
    "voice_off" -> say("Writing down speech is not set up yet.")
    "voice_busy" -> say("Too much is being written down now. Try again in a minute.")
    "asks_closed" -> say("The principal has closed asking for leave in the app.")
    "device_no_taken" -> say("Someone else on the list has this device number.")
    "online_disabled" -> say("Online payment is off right now. Please pay at the office.")
    "invalid_amount" -> say("The amount is not right.")
    "amount_exceeds_due" -> say("You cannot pay more than what is due.")
    "installment_not_due" -> say("Nothing is due on this installment now.")
    "partial_not_allowed" -> say("Pay the whole installment or everything due at once.")
    "amount_too_small" -> say("Pay at least Tk 10 online.")
    "amount_too_large" -> say("You cannot pay more than Tk 5,00,000 at once.")
    "too_many_attempts" -> say("Too many tries. Try again in an hour.")
    "gateway_error" -> say("The payment page could not be opened. Try again a little later.")
    "no_room" -> say("There is no room left on this phone.")
    "too_large" -> say("The file is too big.")
    "learn_closed" -> say("The LMS is not open to you now.")
    "learn_not_now" -> say("This is closed to you now.")
    "unreadable" -> say("The server's answer could not be read. Please update the app.")
    else -> say("Something went wrong. Try again a little later.")
}
