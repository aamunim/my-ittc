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
data class Institution(
    @SerialName("name_bn") val nameBn: String? = null,
    @SerialName("name_en") val nameEn: String? = null,
    /** md5 of the whole profile: fetch /v1/institution again when it changes. */
    @SerialName("profile_hash") val profileHash: String? = null,
)

/** The institute's profile, as on printed receipts. [logo] is a data: URL, or null. */
@Serializable
data class InstitutionProfile(
    @SerialName("name_bn") val nameBn: String? = null,
    @SerialName("name_en") val nameEn: String? = null,
    val address: String? = null,
    val phone: String? = null,
    val web: String? = null,
    @SerialName("receipt_footer") val receiptFooter: String? = null,
    val logo: String? = null,
)

@Serializable
data class InstitutionAnswer(val institution: InstitutionProfile)

@Serializable
data class Modules(val fees: Boolean = true, val academic: Boolean = false)

/** Which ways in are open, as the office set them on the panel. */
@Serializable
data class Login(val password: Boolean = false, val otp: Boolean = true)

@Serializable
data class AppConfig(
    @SerialName("min_version") val minVersion: Int = 1,
    val institution: Institution = Institution(),
    val modules: Modules = Modules(),
    val login: Login = Login(),
)

@Serializable
data class OtpSent(@SerialName("retry_after") val retryAfter: Int = 60)

@Serializable
data class SignedIn(val session: Session, val students: List<Student>)

/** Roll number and password. With the office's password, students is empty until it is changed. */
@Serializable
data class PasswordSignedIn(
    val session: Session,
    @SerialName("must_change_password") val mustChangePassword: Boolean = false,
    val students: List<Student> = emptyList(),
)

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
    /** Today in Bangladesh, by the server's clock (YYYY-MM-DD). */
    val today: String? = null,
    @SerialName("late_fees") val lateFees: List<LateFee> = emptyList(),
    /**
     * The office's rule: no totals, and the amounts covered until the phone's lock is opened. The server then
     * sends no amount but of what is to be paid now. Unknown (a copy kept by an older app): covered.
     */
    @SerialName("hide_fees") val hideFees: Boolean = true,
)

/** The next late fee the office's nightly run would add to an installment, from [from] on. */
@Serializable
data class LateFee(
    @SerialName("installment_id") val installmentId: String,
    val amount: Double = 0.0,
    val from: String,
)

@Serializable
data class ErrorBody(val error: ErrorDetail)

@Serializable
data class ErrorDetail(val code: String, val message: String = "", @SerialName("retry_after") val retryAfter: Int? = null)

/** Paying online: open [checkoutUrl] in the browser, then ask about [tranId]. */
@Serializable
data class PayStarted(@SerialName("checkout_url") val checkoutUrl: String, @SerialName("tran_id") val tranId: String)

/** One online payment. status: started, paid, failed or cancelled. */
@Serializable
data class Payment(
    @SerialName("tran_id") val tranId: String,
    val amount: Double = 0.0,
    val charge: Double = 0.0,
    val status: String = "started",
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("finished_at") val finishedAt: String? = null,
    @SerialName("receipt_no") val receiptNo: String? = null,
)

@Serializable
data class PaymentAnswer(val payment: Payment)

@Serializable
data class Payments(val payments: List<Payment> = emptyList())

@Serializable
data class ReceiptLine(
    val label: String? = null,
    @SerialName("fee_head") val feeHead: String? = null,
    /** The Bangla name, where [feeHead] is the English one: on receipts for something else than fees. */
    @SerialName("fee_head_bn") val feeHeadBn: String? = null,
    val amount: Double = 0.0,
)

/** kind: payment or refund. purpose: fee, service or old_due. */
@Serializable
data class Receipt(
    val id: String,
    @SerialName("receipt_no") val receiptNo: String,
    val kind: String = "payment",
    val purpose: String = "fee",
    val amount: Double = 0.0,
    val method: String? = null,
    @SerialName("received_at") val receivedAt: String? = null,
    val cancelled: Boolean = false,
    @SerialName("verify_url") val verifyUrl: String? = null,
    val lines: List<ReceiptLine> = emptyList(),
)

@Serializable
data class Receipts(val receipts: List<Receipt> = emptyList())

/** The student as the office has them. [photo] changes when the picture does (null: none). */
@Serializable
data class Profile(
    val id: String,
    @SerialName("student_code") val studentCode: String,
    @SerialName("full_name") val fullName: String,
    val phone: String? = null,
    @SerialName("guardian_name") val guardianName: String? = null,
    @SerialName("guardian_phone") val guardianPhone: String? = null,
    @SerialName("blood_group") val bloodGroup: String? = null,
    @SerialName("admitted_on") val admittedOn: String? = null,
    val status: String? = null,
    val course: String? = null,
    val batch: String? = null,
    val session: String? = null,
    val campus: String? = null,
    val photo: String? = null,
)

@Serializable
data class ProfileAnswer(val profile: Profile)

/** The ID card the office printed. status: none, revoked, inactive or valid. */
@Serializable
data class IdCardInfo(
    val status: String = "none",
    val serial: Int? = null,
    @SerialName("issued_on") val issuedOn: String? = null,
    /** The printed card's QR: its public check page. Only for a card that stands. */
    @SerialName("verify_url") val verifyUrl: String? = null,
    /** The card design's colour, #RRGGBB, or null for the brand colour. */
    val color: String? = null,
    @SerialName("valid_until") val validUntil: String? = null,
)

@Serializable
data class CardAnswer(val card: IdCardInfo)

/**
 * An exam the student was put on the list of. [state], the first thing in the way of the admit card:
 * not_allowed, inactive, fee, dues, photo, waiting (for [opensOn]) or open.
 */
@Serializable
data class Exam(
    val id: String,
    val name: String,
    @SerialName("starts_on") val startsOn: String,
    val subjects: List<String> = emptyList(),
    @SerialName("routine_url") val routineUrl: String? = null,
    @SerialName("may_sit") val maySit: Boolean = false,
    /** Class attendance, in percent; null: not known. */
    val attendance: Double? = null,
    @SerialName("opens_on") val opensOn: String,
    val state: String = "",
    /** The college lets them sit though something is left. */
    val allowed: Boolean = false,
    /** The installment of the exam fee. */
    @SerialName("installment_id") val installmentId: String? = null,
    val fee: Double = 0.0,
    @SerialName("fee_due_on") val feeDueOn: String? = null,
    @SerialName("need_fee") val needFee: Boolean = true,
    @SerialName("fee_left") val feeLeft: Double = 0.0,
    @SerialName("need_dues") val needDues: Boolean = true,
    /** Other installments due by the first exam day, the oldest on [duesSince]. */
    @SerialName("dues_left") val duesLeft: Double = 0.0,
    @SerialName("dues_since") val duesSince: String? = null,
    @SerialName("need_photo") val needPhoto: Boolean = false,
    @SerialName("has_photo") val hasPhoto: Boolean = false,
)

@Serializable
data class Exams(val exams: List<Exam> = emptyList())

/** What is printed on an admit card. [signature]: the principal's, a data: URL. */
@Serializable
data class ExamCard(
    val exam: String,
    val subjects: List<String> = emptyList(),
    @SerialName("card_no") val cardNo: Int = 0,
    val name: String,
    @SerialName("student_code") val studentCode: String,
    val course: String? = null,
    val batch: String? = null,
    val session: String? = null,
    @SerialName("verify_url") val verifyUrl: String? = null,
    val signature: String? = null,
)

@Serializable
data class ExamCardAnswer(val card: ExamCard)

/** One line of the account statement. kind: charge, late_fee, discount, payment or refund. */
@Serializable
data class StatementLine(
    val date: String? = null,
    val kind: String = "charge",
    val reversal: Boolean = false,
    val installments: String? = null,
    val heads: String? = null,
    @SerialName("receipt_no") val receiptNo: String? = null,
    val method: String? = null,
    val debit: Double = 0.0,
    val credit: Double = 0.0,
    val balance: Double = 0.0,
)

@Serializable
data class StatementTotals(
    val charged: Double = 0.0,
    val discounted: Double = 0.0,
    val paid: Double = 0.0,
    val balance: Double = 0.0,
)

@Serializable
data class Statement(
    val totals: StatementTotals? = null,
    val lines: List<StatementLine> = emptyList(),
    /** As [Fees.hideFees]: then only what was paid and given back is here. */
    @SerialName("hide_fees") val hideFees: Boolean = true,
)

/** What the app shows on opening, in one answer (/v1/home). [studentId]: whose [fees] these are. */
@Serializable
data class HomeData(
    val config: AppConfig,
    val students: List<Student>,
    @SerialName("student_id") val studentId: String? = null,
    val fees: Fees? = null,
    val profile: Profile? = null,
    val card: IdCardInfo? = null,
    val helplines: List<Helpline>? = null,
    val exams: List<Exam>? = null,
)

/** A number the office put behind the dashboard's Helpline button. */
@Serializable
data class Helpline(val title: String, val name: String? = null, val phone: String)

@Serializable
data class Helplines(val helplines: List<Helpline> = emptyList())
