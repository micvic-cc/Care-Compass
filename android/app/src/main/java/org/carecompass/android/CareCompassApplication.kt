package org.carecompass.android

import android.app.Application
import org.maplibre.android.MapLibre

class CareCompassApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        MapLibre.getInstance(this)
    }
}
