plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("com.chaquo.python")
}

val syncSonicachePython by tasks.registering(Sync::class) {
    from(rootProject.projectDir.resolve("../sonicache")) {
        exclude("**/__pycache__/**")
        exclude("**/*.pyc")
        exclude("web/**")
    }
    into(layout.projectDirectory.dir("src/main/python/sonicache"))
}

tasks.named("preBuild") {
    dependsOn(syncSonicachePython)
}

tasks.matching { it.name.startsWith("merge") && it.name.endsWith("PythonSources") }.configureEach {
    dependsOn(syncSonicachePython)
}

android {
    namespace = "com.mojave333.sonicache"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.mojave333.sonicache"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        jniLibs {
            // Required on Android 10+ so libffmpeg.so is extracted into nativeLibraryDir with +x
            useLegacyPackaging = true
        }
    }
}

chaquopy {
    defaultConfig {
        version = "3.11"
        pip {
            install("yt-dlp")
            install("ytmusicapi")
            install("mutagen")
            install("requests[socks]")
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("io.github.junkfood02.youtubedl-android:library:0.18.1")
    implementation("io.github.junkfood02.youtubedl-android:ffmpeg:0.18.1")
}
