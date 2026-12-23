package bd.edu.ittc.my

import bd.edu.ittc.my.ui.AppIcons
import org.junit.Assert.assertEquals
import org.junit.Test

class IconsTest {
    /** A mistake in a path only shows when the icon is built: build them all. */
    @Test fun everyIconBuilds() {
        val icons = with(AppIcons) { listOf(Home, Card, IdCard, Person, Receipt, Document, Phone, Lock, Eye, EyeOff, Arrow, Back, Check, Cross, Clock, Download, Key, Exit, Book, Language, School, Bell, Folder, Pen, Quiz, Chat, Mark, Calendar, Play, Video, Link, Picture, Star, Next, Camera, Before, Search, Pause, Plus, Minus) }
        assertEquals(40, icons.map { it.name }.distinct().size)
    }
}
