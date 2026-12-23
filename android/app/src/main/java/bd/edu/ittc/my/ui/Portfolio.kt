package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Portfolio
import bd.edu.ittc.my.receipt.portfolioPdf
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import java.io.IOException
import kotlinx.coroutines.launch

/** All the classes a trainee taught, to read and to keep as a PDF. */
@Composable
internal fun PortfolioPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Portfolio.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    val files = phoneFiles()
    val scope = rememberCoroutineScope()
    val brand = LocalBrand.current
    var making by remember { mutableStateOf(false) }
    PageBody(path, leaf, s.lms, top = { Hero(all.title, all.college, Blue, s.back) }) {
        Spacer(Modifier.height(18.dp))
        MainButton(say("Keep as PDF"), {
            making = true
            scope.launch {
                val words = try {
                    val file = files.keepPdf(all.file) { portfolioPdf(all, brand.logoBytes) }
                    if (files.open(file)) say("Saved. It also opens without internet.") else say("Saved, but this phone has no app that opens it.")
                } catch (_: IOException) {
                    say("The PDF could not be saved. Is there room on the phone?")
                }
                s.lms.say(words)
                making = false
            }
        }, busy = making, icon = AppIcons.Download)
        Spacer(Modifier.height(16.dp))
        Card {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                all.facts.forEach { fact ->
                    Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                        Text(fact.name, color = c.onSurfaceVariant, fontSize = 14.sp, modifier = Modifier.weight(1f))
                        Text(fact.text, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, modifier = Modifier.weight(1.4f))
                    }
                }
            }
        }
        if (all.classes.isEmpty()) {
            Spacer(Modifier.height(14.dp))
            Nothing(say("No classes yet."), AppIcons.School)
        }
        all.classes.forEachIndexed { i, one ->
            Heading(digits("${i + 1}. ") + one.title)
            Card {
                Text(one.sub, color = c.onSurfaceVariant, fontSize = 13.5.sp, lineHeight = 18.sp)
                one.plan.forEach { part ->
                    Text(part.title, color = c.primary, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, modifier = Modifier.padding(top = 14.dp, bottom = 4.dp))
                    Prose(part.text, s.vm::openLink)
                }
                one.seen?.let {
                    Box(Modifier.padding(vertical = 16.dp).fillMaxWidth().height(1.dp).background(c.outlineVariant))
                    Observed(it, s)
                }
            }
        }
    }
}
