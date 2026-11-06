# WorkManager's Room 2.6 builds this by reflection, and its own rule doesn't keep the constructor under R8 full mode.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
