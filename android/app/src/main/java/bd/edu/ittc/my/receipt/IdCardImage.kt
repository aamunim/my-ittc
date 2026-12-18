package bd.edu.ittc.my.receipt

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import android.text.Layout
import bd.edu.ittc.my.api.IdCardInfo
import bd.edu.ittc.my.api.Profile
import bd.edu.ittc.my.brand.Brand
import java.io.ByteArrayOutputStream

// The digital ID card, drawn as one picture: the same picture is shown on the screen and saved
// to the phone. It carries the printed card's QR, which opens the card's public check page.

private const val CW = 720
private const val CH = 1120

/** The card colour: the office's card design, else the brand indigo. */
fun cardColor(hex: String?): Int =
    hex?.takeIf { Regex("^#[0-9a-fA-F]{6}$").matches(it) }?.let { Color.parseColor(it) } ?: Color.rgb(67, 56, 202)

fun idCardBitmap(card: IdCardInfo, p: Profile, photo: ByteArray?, brand: Brand): Bitmap {
    val bmp = Bitmap.createBitmap(CW, CH, Bitmap.Config.ARGB_8888)
    val c = Canvas(bmp)
    val main = cardColor(card.color)
    val radius = 44f
    val clip = Path().apply { addRoundRect(RectF(0f, 0f, CW.toFloat(), CH.toFloat()), radius, radius, Path.Direction.CW) }
    c.clipPath(clip)
    c.drawColor(Color.WHITE)

    // The top band: logo, institute, "STUDENT ID CARD".
    val band = 230f
    val darker = Color.rgb((Color.red(main) * 0.7).toInt(), (Color.green(main) * 0.7).toInt(), (Color.blue(main) * 0.7).toInt())
    c.drawRect(0f, 0f, CW.toFloat(), band, Paint().apply { shader = LinearGradient(0f, 0f, CW.toFloat(), band, main, darker, Shader.TileMode.CLAMP) })
    val logo = brand.logoBytes?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }
    val tile = RectF(40f, 50f, 170f, 180f)
    c.drawRoundRect(tile, 28f, 28f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE })
    if (logo != null) {
        val box = tile.width() - 24
        val s = minOf(box / logo.width, box / logo.height)
        val w = logo.width * s
        val h = logo.height * s
        c.drawBitmap(logo, null, RectF(tile.centerX() - w / 2, tile.centerY() - h / 2, tile.centerX() + w / 2, tile.centerY() + h / 2), Paint(Paint.FILTER_BITMAP_FLAG))
    } else {
        val t = paint(40f, main, bold = true).apply { textAlign = Paint.Align.CENTER }
        c.drawText("ITTC", tile.centerX(), tile.centerY() + 14, t)
    }
    val nameH = c.text(brand.name ?: "ITTC", 196f, 62f, CW - 236f, paint(34f, Color.WHITE, bold = true))
    c.text("STUDENT ID CARD", 196f, 70f + nameH, CW - 236f, paint(24f, Color.argb(220, 255, 255, 255)).apply { letterSpacing = 0.12f })

    // The photo and the facts.
    var y = band + 44
    val photoBox = RectF(40f, y, 260f, y + 264)
    val pic = photo?.let { runCatching { BitmapFactory.decodeByteArray(it, 0, it.size) }.getOrNull() }
    c.drawRoundRect(photoBox, 22f, 22f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(238, 242, 255) })
    if (pic != null) {
        c.save()
        c.clipPath(Path().apply { addRoundRect(photoBox, 22f, 22f, Path.Direction.CW) })
        // Fill the box, cropping the longer side.
        val s = maxOf(photoBox.width() / pic.width, photoBox.height() / pic.height)
        val w = pic.width * s
        val h = pic.height * s
        c.drawBitmap(pic, null, RectF(photoBox.centerX() - w / 2, photoBox.centerY() - h / 2, photoBox.centerX() + w / 2, photoBox.centerY() + h / 2), Paint(Paint.FILTER_BITMAP_FLAG))
        c.restore()
    } else {
        val t = paint(80f, main, bold = true).apply { textAlign = Paint.Align.CENTER }
        c.drawText(bd.edu.ittc.my.util.initials(p.fullName), photoBox.centerX(), photoBox.centerY() + 28, t)
    }
    val fx = 290f
    val fw = CW - fx - 40
    var fy = y + 4
    fy += c.text(p.fullName, fx, fy, fw, paint(38f, INK, bold = true)) + 10
    val facts = listOfNotNull(
        "Roll" to p.studentCode,
        p.course?.let { "Course" to it },
        p.batch?.let { "Batch" to it },
        p.session?.let { "Session" to it },
        p.bloodGroup?.takeIf { it.isNotBlank() }?.let { "Blood" to it },
    )
    for ((k, v) in facts) {
        c.text(k.uppercase(), fx, fy, fw, paint(19f, MUTED, bold = true).apply { letterSpacing = 0.08f })
        fy += 24
        fy += c.text(v, fx, fy, fw, paint(27f, INK, bold = true)) + 10
        if (fy > CH - 520) break
    }
    y = maxOf(photoBox.bottom, fy) + 30

    // The QR, or why there is none.
    val qr = card.verifyUrl?.let { qrBitmap(it) }
    val qrSize = 300f
    if (qr != null) {
        val left = (CW - qrSize) / 2
        c.drawBitmap(qr, null, RectF(left, y, left + qrSize, y + qrSize), null)
        y += qrSize + 14
        c.text("Scan to verify", 0f, y, CW.toFloat(), paint(22f, MUTED), Layout.Alignment.ALIGN_CENTER)
        y += 34
    }
    val foot = listOfNotNull(
        card.validUntil?.let { "Valid till $it" },
        card.serial?.takeIf { it > 1 }?.let { "Card no. $it" },
    ).joinToString(" · ")
    if (foot.isNotEmpty()) c.text(foot, 0f, y, CW.toFloat(), paint(22f, MUTED, bold = true), Layout.Alignment.ALIGN_CENTER)

    // A thin band in the card colour at the foot.
    c.drawRect(0f, CH - 22f, CW.toFloat(), CH.toFloat(), Paint().apply { color = main })

    if (card.status != "valid") {
        c.save()
        c.rotate(-24f, CW / 2f, CH / 2f)
        val stamp = paint(96f, Color.argb(150, 220, 38, 38), bold = true).apply { textAlign = Paint.Align.CENTER }
        c.drawText("NOT VALID", CW / 2f, CH / 2f + 30, stamp)
        c.restore()
    }
    return bmp
}

fun pngBytes(b: Bitmap): ByteArray = ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.PNG, 100, it) }.toByteArray()
