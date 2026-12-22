package bd.edu.ittc.my

import bd.edu.ittc.my.ui.AppIcons
import org.junit.Assert.assertEquals
import org.junit.Test

class IconsTest {
    /** A mistake in a path only shows when the icon is built: build them all. */
    @Test fun everyIconBuilds() {
        val icons = with(AppIcons) { listOf(Home, Card, IdCard, Person, Receipt, Document, Phone, Lock, Eye, EyeOff, Arrow, Back, Check, Cross, Clock, Download, Key, Exit) }
        assertEquals(18, icons.map { it.name }.distinct().size)
    }
}
