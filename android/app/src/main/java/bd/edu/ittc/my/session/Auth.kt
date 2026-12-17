package bd.edu.ittc.my.session

import bd.edu.ittc.my.api.ApiClient
import bd.edu.ittc.my.api.ApiException
import bd.edu.ittc.my.api.Session
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

/** Thrown when the session is gone for good: the student must sign in again. */
class SignedOut : Exception("signed out")

/**
 * Runs API calls with a fresh access token. A token about to expire is refreshed first; an
 * "unauthorized" answer refreshes once and tries again. A refresh token works only once, so
 * refreshes never run two at a time.
 */
class Auth(
    private val api: ApiClient,
    private val store: SessionStore,
    private val now: () -> Long = { System.currentTimeMillis() / 1000 },
) {
    private val lock = Mutex()

    val signedIn: Boolean get() = store.load() != null

    fun start(session: Session) = store.save(session)

    suspend fun signOut() {
        val s = store.load()
        store.save(null)
        if (s != null) api.logout(s.accessToken)
    }

    suspend fun <T> call(block: suspend (token: String) -> T): T {
        val first = token(forceRefresh = false)
        return try {
            block(first)
        } catch (e: ApiException) {
            if (e.code != "unauthorized") throw e
            block(token(forceRefresh = true, stale = first))
        }
    }

    private suspend fun token(forceRefresh: Boolean, stale: String? = null): String = lock.withLock {
        val s = store.load() ?: throw SignedOut()
        // Another call may have refreshed while this one waited.
        if (stale != null && s.accessToken != stale) return@withLock s.accessToken
        if (!forceRefresh && s.expiresAt - now() > 60) return@withLock s.accessToken
        val fresh = try {
            api.refresh(s.refreshToken).session
        } catch (e: ApiException) {
            if (e.code == "unauthorized" || e.code == "invalid_request") {
                store.save(null)
                throw SignedOut()
            }
            throw e
        }
        store.save(fresh)
        fresh.accessToken
    }
}
