package bd.edu.ittc.my.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// The API's answers (docs/app-api.md). New fields may appear at any time and are ignored.

@Serializable
data class Session(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("expires_at") val expiresAt: Long,
)

@Serializable
data class Student(
    val id: String,
    @SerialName("student_code") val studentCode: String,
    @SerialName("full_name") val fullName: String,
    val course: String? = null,
    val batch: String? = null,
    val status: String? = null,
)

@Serializable
data class Institution(@SerialName("name_bn") val nameBn: String? = null, @SerialName("name_en") val nameEn: String? = null)

@Serializable
data class Modules(val fees: Boolean = true, val academic: Boolean = false)

@Serializable
data class AppConfig(
    @SerialName("min_version") val minVersion: Int = 1,
    val institution: Institution = Institution(),
    val modules: Modules = Modules(),
)

@Serializable
data class OtpSent(@SerialName("retry_after") val retryAfter: Int = 60)

@Serializable
data class SignedIn(val session: Session, val students: List<Student>)

@Serializable
data class Refreshed(val session: Session)

@Serializable
data class Me(val students: List<Student>)

@Serializable
data class Totals(
    val charged: Double = 0.0,
    val discounted: Double = 0.0,
    val paid: Double = 0.0,
    val balance: Double = 0.0,
    val payable: Double = 0.0,
)

@Serializable
data class Installment(
    val id: String,
    val label: String,
    @SerialName("due_on") val dueOn: String? = null,
    val charged: Double = 0.0,
    val discounted: Double = 0.0,
    val paid: Double = 0.0,
    val balance: Double = 0.0,
    /** paid, overdue, partly_paid or due */
    val status: String = "due",
)

@Serializable
data class DueNow(val id: String, val label: String, @SerialName("due_on") val dueOn: String? = null, val due: Double = 0.0)

@Serializable
data class Online(
    val enabled: Boolean = false,
    @SerialName("partial_allowed") val partialAllowed: Boolean = false,
    @SerialName("charge_percent") val chargePercent: Double = 0.0,
    val gateway: String? = null,
    @SerialName("test_mode") val testMode: Boolean = false,
)

@Serializable
data class Fees(
    val student: Student,
    val totals: Totals = Totals(),
    val installments: List<Installment> = emptyList(),
    @SerialName("due_now") val dueNow: List<DueNow> = emptyList(),
    val online: Online = Online(),
)

@Serializable
data class ErrorBody(val error: ErrorDetail)

@Serializable
data class ErrorDetail(val code: String, val message: String = "", @SerialName("retry_after") val retryAfter: Int? = null)
