package bd.edu.ittc.my.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull

/** True when [ms] have gone by since [key] became what it is. */
@Composable
internal fun later(ms: Long, key: Any?): Boolean {
    var gone by remember(key) { mutableStateOf(false) }
    LaunchedEffect(key) {
        delay(ms)
        gone = true
    }
    return gone
}

/**
 * A page that can be pulled down for something new. It also looks by itself when it is opened: the arrow is
 * not shown then. When an old copy is seen and the new one takes long, [old] is said over the page, which
 * stays where it is.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Pulled(loading: Boolean, onRefresh: () -> Unit, modifier: Modifier, old: String? = null, content: @Composable BoxScope.() -> Unit) {
    var pulled by remember { mutableStateOf(false) }
    val now by rememberUpdatedState(loading)
    if (pulled) {
        LaunchedEffect(Unit) {
            withTimeoutOrNull(500) { snapshotFlow { now }.first { it } }
            snapshotFlow { now }.first { !it }
            pulled = false
        }
    }
    PullToRefreshBox(isRefreshing = pulled, onRefresh = {
        pulled = true
        onRefresh()
    }, modifier = modifier) {
        content()
        val waits = loading && old != null
        if (later(2500, waits) && waits && !pulled) {
            val c = MaterialTheme.colorScheme
            Text(
                old.orEmpty(), color = c.inverseOnSurface, fontSize = 12.5.sp, textAlign = TextAlign.Center,
                modifier = Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(start = Edge, end = Edge, bottom = MenuSpace).clip(CircleShape).background(c.inverseSurface.copy(alpha = 0.92f)).padding(16.dp, 8.dp),
            )
        }
    }
}
