package bd.edu.ittc.my.brand

import bd.edu.ittc.my.api.InstitutionProfile
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.util.Base64

/**
 * The institute's name, address and logo, for the sign-in screen and the receipts the app saves.
 * [profileHash] is the hash the API gave with it (/v1/config), to know when to fetch it again.
 */
@Serializable
data class Brand(
    val profile: InstitutionProfile = InstitutionProfile(),
    val profileHash: String? = null,
    /** True once the whole profile (logo, address...) came from /v1/institution. */
    val complete: Boolean = false,
) {
    /** The name to show: English when the office gave one, else the Bangla one. */
    val name: String? get() = profile.nameEn?.takeIf { it.isNotBlank() } ?: profile.nameBn?.takeIf { it.isNotBlank() }

    /** The logo's bytes when it is a PNG or JPEG (an SVG cannot be shown here), else [ours]. */
    val logoBytes: ByteArray? by lazy { logoImage(profile.logo) ?: ours }

    companion object {
        /** The college's logo as it came with the app: seen until the office's own is on the phone. */
        @Volatile
        var ours: ByteArray? = null
    }
}

/** The office's web address as an https link, or null. */
fun webLink(web: String?): String? {
    val host = web?.trim()?.replaceFirst(Regex("^https?://", RegexOption.IGNORE_CASE), "")?.trimEnd('/') ?: return null
    return if (Regex("^[A-Za-z0-9.-]+\\.[A-Za-z]{2,}(/\\S*)?$").matches(host)) "https://$host" else null
}

/** A tel: link for the first of the office's phone numbers (Latin or Bangla digits), or null. */
fun dialLink(phone: String?): String? {
    val first = phone?.split(',', '/', ';', '|')?.firstOrNull() ?: return null
    val number = first.mapNotNull { c -> if (c == '+') c else Character.digit(c, 10).takeIf { it >= 0 }?.digitToChar() }.joinToString("")
    return if (number.length in 5..15) "tel:$number" else null
}

/** The image in a data: URL, for PNG and JPEG only; null for anything else. */
fun logoImage(dataUrl: String?): ByteArray? {
    if (dataUrl == null) return null
    val m = Regex("^data:image/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$").matchEntire(dataUrl) ?: return null
    return runCatching { Base64.getDecoder().decode(m.groupValues[2]) }.getOrNull()?.takeIf { it.isNotEmpty() }
}

/** Keeps the brand in the app's own files, so it shows at once and offline. [dir] null: memory only. */
class BrandStore(private val dir: File?) {
    private val json = Json { ignoreUnknownKeys = true }
    private var memory: Brand? = null

    fun load(): Brand? {
        memory?.let { return it }
        val f = dir?.let { File(it, "brand.json") } ?: return null
        return runCatching { json.decodeFromString(Brand.serializer(), f.readText()) }.getOrNull()?.also { memory = it }
    }

    fun save(brand: Brand) {
        memory = brand
        val d = dir ?: return
        runCatching {
            d.mkdirs()
            val tmp = File(d, "brand.json.tmp")
            tmp.writeText(json.encodeToString(Brand.serializer(), brand))
            tmp.renameTo(File(d, "brand.json"))
        }
    }
}
