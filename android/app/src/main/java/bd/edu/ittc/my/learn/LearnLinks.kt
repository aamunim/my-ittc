package bd.edu.ittc.my.learn

import java.net.URI
import java.net.URLEncoder

/** What a link on an LMS page does in the app. */
sealed interface LinkTo {
    /** A page of the LMS: shown where it is. */
    data object Here : LinkTo
    /** The LMS asks to sign in: the app opens it again with its own sign-in. */
    data object SignIn : LinkTo
    /** The app's own fees page. */
    data object Fees : LinkTo
    /** The files kept on this phone. */
    data object Files : LinkTo
    /** The page on paper, or as a PDF: the phone's own print screen. */
    data object Print : LinkTo
    /** The app's own sign-in page (from the teachers' one). */
    data object Leave : LinkTo
    /** The browser, the dialler or the mail app. */
    data class Outside(val url: String) : LinkTo
    data object Nothing : LinkTo
}

/** Only pages of the LMS are shown in the app: a WebView with the student's sign-in opens nothing else. */
fun linkTo(url: String, site: String): LinkTo {
    val uri = runCatching { URI(url) }.getOrNull() ?: return if (url.startsWith("https://")) LinkTo.Outside(url) else LinkTo.Nothing
    if (uri.scheme == "myittc") {
        return when (uri.host) {
            "fees" -> LinkTo.Fees
            "files" -> LinkTo.Files
            "print" -> LinkTo.Print
            "signin" -> LinkTo.Leave
            else -> LinkTo.Nothing
        }
    }
    if (uri.scheme == "tel" || uri.scheme == "mailto") return LinkTo.Outside(url)
    if (uri.scheme != "https") return LinkTo.Nothing
    val page = learnPage(url, site) ?: return LinkTo.Outside(url)
    return if (page.substringBefore('?').removePrefix("bn/") == "learn/login") LinkTo.SignIn else LinkTo.Here
}

/** "learn/materials?kind=pdf" when the address is a page of the LMS. */
fun learnPage(url: String, site: String): String? {
    val uri = runCatching { URI(url) }.getOrNull() ?: return null
    val home = URI(site)
    if (uri.scheme != home.scheme || uri.host != home.host || uri.port != home.port || uri.userInfo != null) return null
    val path = uri.rawPath.orEmpty()
    val base = home.rawPath.orEmpty().trimEnd('/') + "/"
    if (!path.startsWith(base) || path.contains("..") || path.contains("//")) return null
    val page = path.removePrefix(base)
    val inside = page.removePrefix("bn/")
    if (inside != "learn" && !inside.startsWith("learn/")) return null
    return page + (uri.rawQuery?.let { "?$it" } ?: "")
}

/** The same page of the LMS in the app's language. */
fun inTongue(page: String?, bangla: Boolean): String? = when {
    // One address for both: a cookie says which.
    page?.startsWith("staff/") == true -> page
    bangla -> "bn/" + (page?.removePrefix("bn/") ?: "learn")
    else -> page?.removePrefix("bn/")
}

/** The address that opens the LMS, at the page last seen. */
fun startAt(start: String, page: String?): String =
    if (page == null || page.removePrefix("bn/").startsWith("learn/app") || page.removePrefix("bn/").startsWith("learn/login")) start else "$start?to=${URLEncoder.encode(page, "UTF-8")}"

/** A name for a downloaded file that is safe on the phone. */
fun fileName(disposition: String?, url: String, extension: String?): String {
    val star = disposition?.let { Regex("filename\\*\\s*=\\s*(?:utf-8)?''([^;]+)", RegexOption.IGNORE_CASE).find(it)?.groupValues?.get(1) }
        ?.let { runCatching { java.net.URLDecoder.decode(it.replace("+", "%2B"), "UTF-8") }.getOrNull() }
    val plain = disposition?.let { Regex("filename\\s*=\\s*\"?([^\";]+)\"?", RegexOption.IGNORE_CASE).find(it)?.groupValues?.get(1) }
    val name = (star ?: plain ?: url.substringBefore('?').trimEnd('/').substringAfterLast('/')).replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), " ").trim().trimStart('.')
    val good = name.ifEmpty { "file" }
    val dot = good.lastIndexOf('.').takeIf { it > 0 && good.length - it in 2..6 }
    val end = if (dot != null) good.substring(dot) else extension?.let { ".$it" }.orEmpty()
    return good.substring(0, dot ?: good.length).take(80).trim() + end
}

/** [name] for the file that came [from] there, with a number when another file has it. [has]: from where the one of a name came, null when there is none. */
fun ownName(name: String, from: String, has: (String) -> String?): String {
    val end = name.substringAfterLast('.', "").let { if (it.isEmpty()) "" else ".$it" }
    return generateSequence(1) { it + 1 }.map { if (it == 1) name else "${name.removeSuffix(end)} ($it)$end" }.first { has(it).let { had -> had == null || had == from } }
}
