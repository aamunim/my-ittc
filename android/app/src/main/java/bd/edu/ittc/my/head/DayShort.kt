package bd.edu.ittc.my.head

import bd.edu.ittc.my.util.banglaDigits

/**
 * The day in a few Bangla sentences, to be read aloud. They are made here out of the records, so every
 * number in them is one of the numbers on the page.
 */
fun dayShort(day: HeadDay, tasks: List<HeadTask>): String {
    fun names(people: List<HeadDay.Row>) = people.take(4).joinToString(", ") { it.name } + if (people.size > 4) " এবং আরও ${people.size - 4} জন" else ""
    val said = mutableListOf<String>()
    if (day.offWhy != null) {
        said += "আজ ছুটির দিন।"
        if (day.here.isNotEmpty()) said += "তবু ${day.here.size} জন এসেছেন।"
    } else if (day.due.isNotEmpty()) {
        said += if (day.here.size == day.due.size) "আজ ${day.due.size} জনের সবাই এসেছেন।" else "আজ ${day.due.size} জনের ${day.here.size} জন এসেছেন।"
        val late = day.here.filter { it.status == "late" }
        if (late.isNotEmpty()) said += "দেরিতে এসেছেন ${names(late)}।"
        val waiting = day.missing.filter { it.status == "waiting" }
        val absent = day.missing - waiting.toSet()
        if (waiting.isNotEmpty()) said += "এখনো আসেননি ${names(waiting)}।"
        if (absent.isNotEmpty()) said += "আসেননি ${names(absent)}।"
        val leave = day.away.filter { it.status == "leave" }
        val duty = day.away - leave.toSet()
        if (leave.isNotEmpty()) said += "ছুটিতে আছেন ${names(leave)}।"
        if (duty.isNotEmpty()) said += "বাইরের কাজে আছেন ${names(duty)}।"
    }
    val finished = tasks.count { it.sentAt?.take(10) == day.today && it.state in listOf("sent", "done") }
    if (finished > 0) said += "আজ ${finished}টা কাজ শেষ হয়েছে।"
    val late = tasks.filter { it.late > 0 && it.state in listOf("open", "back") }
    if (late.size == 1) said += "একটা কাজে ${late[0].late} দিন দেরি হয়েছে।" else if (late.isNotEmpty()) said += "${late.size}টা কাজে দেরি হচ্ছে, সবচেয়ে বেশি ${late.maxOf { it.late }} দিন।"
    val waits = day.asks.size + day.times.size + day.tasks.size
    if (waits > 0) said += "আপনার উত্তরের অপেক্ষায় আছে ${waits}টা বিষয়।"
    return banglaDigits(said.joinToString(" "))
}
