package com.nivedin.dailygoals

import android.app.Application

class WatchApp : Application() {
  override fun onCreate() {
    super.onCreate()
    Store.init(this)
  }
}
