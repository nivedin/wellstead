import java.util.Properties

plugins {
  id("com.android.application") version "9.2.1"
  id("org.jetbrains.kotlin.plugin.compose") version "2.2.10"
}

// The key release builds are signed with, the phone's own: see plugins/release-signing.js.
val releaseKeyFile = rootProject.file("../keystore.properties")
val releaseKey = Properties().apply { if (releaseKeyFile.exists()) releaseKeyFile.inputStream().use(::load) }

android {
  // The Data Layer only connects apps with the same package and signing key as the phone's.
  namespace = "com.nivedin.dailygoals"
  compileSdk = 37

  defaultConfig {
    applicationId = "com.nivedin.dailygoals"
    minSdk = 30
    targetSdk = 36
    // Play counts the watch's builds and the phone's as one app's, and no two may share a number:
    // the phone's count up from 1, the watch's from a million and one.
    versionCode = 1_000_003
    versionName = "1.0.0"
  }

  signingConfigs {
    getByName("debug") {
      storeFile = file("../android/app/debug.keystore")
      storePassword = "android"
      keyAlias = "androiddebugkey"
      keyPassword = "android"
    }
    if (releaseKeyFile.exists()) {
      create("release") {
        storeFile = file(releaseKey.getProperty("storeFile"))
        storePassword = releaseKey.getProperty("storePassword")
        keyAlias = releaseKey.getProperty("keyAlias")
        keyPassword = releaseKey.getProperty("keyPassword")
      }
    }
  }

  buildTypes {
    release {
      signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
      isMinifyEnabled = true
      isShrinkResources = true
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
    }
  }

  buildFeatures {
    compose = true
  }

  // What the phone, this app and the Apple Watch app are each tested against: see ../fixtures/watch-sync.
  sourceSets {
    getByName("test") {
      resources.directories.add("../fixtures/watch-sync")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
}

dependencies {
  implementation("androidx.activity:activity-compose:1.10.1")
  implementation("androidx.core:core-ktx:1.16.0")
  implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.4")
  implementation("androidx.wear:wear-ongoing:1.1.0")
  implementation("androidx.wear.compose:compose-foundation:1.7.1")
  implementation("androidx.wear.compose:compose-material3:1.7.1")
  implementation("com.google.android.gms:play-services-wearable:20.0.1")
  implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.10.2")

  testImplementation("junit:junit:4.13.2")
  testImplementation("org.json:json:20250517")
}
