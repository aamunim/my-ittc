import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// The API's address: MY_ITTC_API_URL from the environment (CI release), else local.properties
// (my.ittc.api.url), else a placeholder that answers nothing. The app has no database address or key.
val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
val apiUrl: String = (System.getenv("MY_ITTC_API_URL") ?: localProps.getProperty("my.ittc.api.url")
    ?: "https://api.invalid/functions/v1/app-api").trimEnd('/')
require(apiUrl.startsWith("https://")) { "MY_ITTC_API_URL must be an https:// address" }

// The college's website, whose LMS the app shows. A public address, so it stands here.
val siteUrl: String = (System.getenv("MY_ITTC_SITE_URL") ?: localProps.getProperty("my.ittc.site.url")
    ?: "https://ittc.edu.bd").trimEnd('/')
require(siteUrl.startsWith("https://")) { "MY_ITTC_SITE_URL must be an https:// address" }

// Firebase (waking the principal's phone) from app/google-services.json, which CI writes and git
// ignores; without the file the app goes without it. Read here: started by hand (HeadPush.kt).
val firebase: Map<String, String> = file("google-services.json").takeIf { it.exists() }?.let { f ->
    val all = groovy.json.JsonSlurper().parse(f) as Map<*, *>
    val project = all["project_info"] as Map<*, *>
    val ours = (all["client"] as List<*>).map { it as Map<*, *> }.firstOrNull { c ->
        ((c["client_info"] as Map<*, *>)["android_client_info"] as Map<*, *>)["package_name"] == "bd.edu.ittc.my"
    } ?: error("google-services.json is not for bd.edu.ittc.my")
    mapOf(
        "PROJECT" to "${project["project_id"]}", "SENDER" to "${project["project_number"]}",
        "APP" to "${(ours["client_info"] as Map<*, *>)["mobilesdk_app_id"]}", "KEY" to "${((ours["api_key"] as List<*>)[0] as Map<*, *>)["current_key"]}",
    )
}.orEmpty()

// Release signing from the environment only (CI writes the keystore; see docs/ci-cd.md).
val uploadStore: String? = System.getenv("MY_ITTC_UPLOAD_STORE_FILE")

android {
    namespace = "bd.edu.ittc.my"
    compileSdk = 36

    defaultConfig {
        applicationId = "bd.edu.ittc.my"
        minSdk = 26
        targetSdk = 36
        versionCode = (findProperty("versionCode") as String?)?.toInt() ?: 1
        versionName = (findProperty("versionName") as String?) ?: "0.1.0"
        buildConfigField("String", "API_URL", "\"$apiUrl\"")
        buildConfigField("String", "SITE_URL", "\"$siteUrl\"")
        for (name in listOf("PROJECT", "SENDER", "APP", "KEY")) buildConfigField("String", "FIREBASE_$name", "\"${firebase[name].orEmpty()}\"")
    }

    // The app is in Bangla (and English for the system's own text): drop the other languages the
    // libraries bring, to keep the APK small.
    androidResources {
        localeFilters += listOf("en", "bn")
    }

    packaging {
        resources {
            excludes += listOf("DebugProbesKt.bin", "kotlin-tooling-metadata.json", "kotlin/**", "META-INF/*.version")
        }
    }

    signingConfigs {
        if (uploadStore != null) {
            create("upload") {
                storeFile = file(uploadStore)
                storePassword = System.getenv("MY_ITTC_UPLOAD_STORE_PASSWORD")
                keyAlias = System.getenv("MY_ITTC_UPLOAD_KEY_ALIAS")
                keyPassword = System.getenv("MY_ITTC_UPLOAD_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (uploadStore != null) signingConfig = signingConfigs.getByName("upload")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = true
        // Newer library versions are chosen on purpose, in their own PRs.
        disable += setOf("GradleDependency", "NewerVersionAvailable", "AndroidGradlePluginVersion")
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.browser)
    // Asks the LMS for news about every half hour, and for the fees that fall due.
    implementation(libs.androidx.work)
    // QR codes on the receipts the app saves (the receipt check link).
    implementation(libs.zxing.core)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.play.services.sms)
    implementation(libs.firebase.messaging)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.okhttp)
    debugImplementation(libs.compose.ui.tooling)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.okhttp.mockwebserver)
}
