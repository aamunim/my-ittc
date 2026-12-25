package bd.edu.ittc.my

import bd.edu.ittc.my.api.InstitutionProfile
import bd.edu.ittc.my.brand.Brand
import bd.edu.ittc.my.brand.BrandStore
import bd.edu.ittc.my.brand.logoImage
import bd.edu.ittc.my.receipt.methodName
import bd.edu.ittc.my.receipt.receiptFileName
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.nio.file.Files

class BrandTest {
    @Test fun logosThatCanBeShown() {
        assertArrayEquals(byteArrayOf(1, 2, 3), logoImage("data:image/png;base64,AQID"))
        assertArrayEquals(byteArrayOf(1, 2, 3), logoImage("data:image/jpeg;base64,AQID"))
        assertNull(logoImage("data:image/svg+xml;base64,PHN2Zz4="))
        assertNull(logoImage("https://example.invalid/logo.png"))
        assertNull(logoImage(null))
        assertNull(logoImage("data:image/png;base64,"))
    }

    @Test fun theAppsOwnLogoUntilTheOfficesIsThere() {
        Brand.ours = byteArrayOf(9)
        try {
            assertArrayEquals(byteArrayOf(9), Brand().logoBytes)
            assertArrayEquals(byteArrayOf(9), Brand(InstitutionProfile(logo = "data:image/svg+xml;base64,PHN2Zz4=")).logoBytes)
            assertArrayEquals(byteArrayOf(1, 2, 3), Brand(InstitutionProfile(logo = "data:image/png;base64,AQID")).logoBytes)
        } finally {
            Brand.ours = null
        }
        assertEquals(0xFFD8, java.io.File("src/main/res/raw/college_logo.jpg").readBytes().let { (it[0].toInt() and 255 shl 8) or (it[1].toInt() and 255) })
    }

    @Test fun theNameToShow() {
        assertEquals("Test Institute", Brand(InstitutionProfile(nameBn = "টেস্ট", nameEn = "Test Institute")).name)
        assertEquals("টেস্ট", Brand(InstitutionProfile(nameBn = "টেস্ট", nameEn = " ")).name)
        assertNull(Brand().name)
    }

    @Test fun keptOnThePhone() {
        val dir = Files.createTempDirectory("brand").toFile()
        val b = Brand(InstitutionProfile(nameBn = "টেস্ট", nameEn = "Test Institute", logo = "data:image/png;base64,AQID"), "h1", complete = true)
        BrandStore(dir).save(b)
        val again = BrandStore(dir).load()
        assertEquals(b, again)
        assertArrayEquals(byteArrayOf(1, 2, 3), again!!.logoBytes)
        assertNull(BrandStore(null).load())
        dir.deleteRecursively()
    }

    @Test fun receiptFiles() {
        assertEquals("Receipt-R-2027-00123.pdf", receiptFileName("R-2027-00123"))
        assertEquals("Receipt-A-B-C.pdf", receiptFileName("A/B C"))
        assertEquals("Cash", methodName("cash"))
        assertEquals("Mobile banking", methodName("mobile_banking"))
        assertEquals("", methodName(null))
    }
}
