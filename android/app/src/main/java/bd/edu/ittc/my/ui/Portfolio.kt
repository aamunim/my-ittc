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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import bd.edu.ittc.my.learn.Leaf
import bd.edu.ittc.my.learn.Portfolio
import bd.edu.ittc.my.learn.ResultSheet
import bd.edu.ittc.my.receipt.portfolioPdf
import bd.edu.ittc.my.receipt.resultPdf
import bd.edu.ittc.my.util.digits
import bd.edu.ittc.my.util.say
import java.io.IOException
import kotlinx.coroutines.launch

/** All the classes a trainee taught, to read and to keep as a PDF. */
@Composable
internal fun PortfolioPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, Portfolio.serializer()) ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    PageBody(path, leaf, s.lms, top = { Hero(all.title, all.college, Blue, s.back) }) {
        Spacer(Modifier.height(18.dp))
        KeepPdf(all.file, s) { portfolioPdf(all, it) }
        Spacer(Modifier.height(16.dp))
        Facts(all.facts)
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

/** Makes a paper on the phone, keeps it there and opens it. [make] gets the college's logo. */
@Composable
internal fun KeepPdf(title: String, s: Place, make: (ByteArray?) -> ByteArray) {
    val files = phoneFiles()
    val scope = rememberCoroutineScope()
    val brand = LocalBrand.current
    var making by remember { mutableStateOf(false) }
    MainButton(say("Keep as PDF"), {
        making = true
        scope.launch {
            val words = try {
                val file = files.keepPdf(title) { make(brand.logoBytes) }
                if (files.open(file)) say("Saved. It also opens without internet.") else say("Saved, but this phone has no app that opens it.")
            } catch (_: IOException) {
                say("The PDF could not be saved. Is there room on the phone?")
            }
            s.lms.say(words)
            making = false
        }
    }, busy = making, icon = AppIcons.Download)
}

@Composable
private fun Facts(facts: List<Portfolio.Fact>) {
    val c = MaterialTheme.colorScheme
    Card {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            facts.forEach { fact ->
                Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Text(fact.name, color = c.onSurfaceVariant, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    Text(fact.text, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, modifier = Modifier.weight(1.4f))
                }
            }
        }
    }
}

/** The published marks as one paper, to read and to keep as a PDF. */
@Composable
internal fun ResultSheetPage(path: String, leaf: Leaf, s: Place) {
    val all = read(leaf.sheet, ResultSheet.serializer())?.takeIf { it.head.isNotEmpty() } ?: return Unreadable(path, s.lms)
    val c = MaterialTheme.colorScheme
    PageBody(path, leaf, s.lms, top = { Hero(all.title, listOf(all.college, all.under).joinToString(", "), onBack = s.back) }) {
        s.Fee(leaf)
        Spacer(Modifier.height(18.dp))
        KeepPdf(all.file, s) { resultPdf(all, it) }
        Spacer(Modifier.height(16.dp))
        Card {
            all.sums.chunked(2).forEachIndexed { i, two ->
                Row(Modifier.fillMaxWidth().padding(top = if (i == 0) 0.dp else 14.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    two.forEach { sum ->
                        Column(Modifier.weight(1f).semantics(mergeDescendants = true) {}) {
                            Text(sum.name, color = c.onSurfaceVariant, fontSize = 13.5.sp)
                            Text(sum.text, color = if (sum.bad) c.error else c.onSurface, fontWeight = FontWeight.ExtraBold, fontSize = 23.sp, lineHeight = 29.sp)
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Card(padding = 0) {
            all.rows.forEachIndexed { i, row ->
                if (i > 0) Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp).height(1.dp).background(c.outlineVariant))
                Row(Modifier.fillMaxWidth().padding(16.dp, 13.dp).semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text(row.name, color = c.onSurface, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, lineHeight = 20.sp)
                        Text(row.wait ?: all.head.take(all.parts).mapIndexed { n, part -> part.name + " " + row.cells.getOrElse(n) { "–" } + (part.most?.let { " / $it" } ?: "") }.joinToString(", "), color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 2.dp))
                    }
                    if (row.wait == null) {
                        val ink = if (row.bad) c.error else c.onSurface
                        Column(horizontalAlignment = Alignment.End) {
                            row.cells.getOrNull(all.parts)?.let { Text(it, color = ink, fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, lineHeight = 24.sp) }
                            row.cells.getOrNull(all.parts + 1)?.let { Text(it, color = ink, fontWeight = FontWeight.Bold, fontSize = 14.sp) }
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Facts(all.facts)
        all.notes.forEach { Text(it, color = c.onSurfaceVariant, fontSize = 13.sp, lineHeight = 18.sp, modifier = Modifier.padding(top = 12.dp)) }
    }
}
