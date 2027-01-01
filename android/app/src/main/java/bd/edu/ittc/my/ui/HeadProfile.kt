package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.head.ASK_PROFILE
import bd.edu.ittc.my.head.HeadDesk
import bd.edu.ittc.my.head.HeadPage
import bd.edu.ittc.my.head.HeadProfile
import bd.edu.ittc.my.util.clock
import bd.edu.ittc.my.util.dateTime
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.initials
import bd.edu.ittc.my.util.say
import bd.edu.ittc.my.util.shortDate
import bd.edu.ittc.my.util.weekday

/** Who is signed in to staff attendance, for themselves: the principal or one of the staff. To look at only. */
@Composable
internal fun ProfilePage(desk: HeadDesk) {
    val got = answer(desk, ASK_PROFILE)
    val me = got.data as? HeadProfile
    Column(Modifier.fillMaxSize()) {
        TopBar(say("My profile"), onBack = desk::back)
        HeadBody(got, { desk.load(ASK_PROFILE) }) {
            if (me == null) return@HeadBody
            val staff = me.kind == "staff"
            Part {
                Spacer(Modifier.height(18.dp))
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Ink).padding(18.dp).semantics(mergeDescendants = true) {},
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Box(Modifier.size(68.dp).clip(CircleShape).background(Color.White), contentAlignment = Alignment.Center) {
                        Text(initials(me.name), color = Ink, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp)
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(me.name, color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 21.sp, lineHeight = 26.sp)
                        Text(if (staff) me.post.ifBlank { say("Staff") } else say("Principal"), color = Color(0xFFC9DDED), fontSize = 15.sp, lineHeight = 20.sp)
                    }
                }
                val h = me.hours
                val times = h.runs()
                val office = (if (times.map { it.second }.distinct().size == 1) listOf(say("Office time") to hoursOf(times[0].second)) else times.map { (days, time) -> daysOf(days) to hoursOf(time) }) + listOf(
                    say("Weekly holiday") to h.weeklyOff.sortedBy { (it + 1) % 7 }.joinToString(", ") { weekday(it) }.ifEmpty { say("None") },
                )
                Spacer(Modifier.height(16.dp))
                if (staff) {
                    Lines(
                        listOf(
                            say("Mobile number") to digits(me.phone ?: me.login),
                            say("Number on the device") to me.deviceNo?.let(::digits),
                            say("On the list since") to me.fromDay?.let { shortDate(it) },
                        ) + office,
                    )
                    me.month?.let { m ->
                        Heading(say("This month until today"), say("My month"), { desk.go(HeadPage.One(me.id, me.name, me.today.take(8) + "01")) })
                        Lines(
                            listOf(say("On time") to digits("${m.onTime}"), say("Late") to digits("${m.late}"), say("Absent") to digits("${m.absent}"), say("Leave") to digits("${m.leave}")) +
                                if (m.duty > 0) listOf(say("Outside duty") to digits("${m.duty}")) else emptyList(),
                        )
                    }
                } else {
                    Lines(listOf(say("People on the list") to digits("${me.people}")) + office)
                }
                Heading(say("Sign-in"))
                Lines(
                    listOf(
                        say("Signs in with") to if (staff) digits(me.login) else me.login,
                        say("Last sign-in") to dateTime(me.lastLoginAt),
                        say("Password set") to dateTime(me.passwordSetAt),
                    ),
                )
                Spacer(Modifier.height(12.dp))
                Card(padding = 0) { SettingRow(say("Change password")) { desk.go(HeadPage.Password) } }
                Text(
                    if (staff) say("Is something wrong here? Tell the principal, who can correct it.") else say("The name and the email are changed in the admin panel, under Settings, Staff attendance."),
                    color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 10.dp),
                )
            }
        }
    }
}

/** Names and what they are; what is not known is left out. */
@Composable
private fun Lines(rows: List<Pair<String, String?>>) = Card(padding = 0) {
    rows.filter { !it.second.isNullOrBlank() }.forEachIndexed { i, (name, value) ->
        if (i > 0) Rule()
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 13.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(name, color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 14.sp, lineHeight = 18.sp, modifier = Modifier.weight(1f))
            Text(value.orEmpty(), fontWeight = FontWeight.Bold, fontSize = 15.sp, lineHeight = 20.sp, textAlign = TextAlign.End, modifier = Modifier.weight(1.4f))
        }
    }
}
