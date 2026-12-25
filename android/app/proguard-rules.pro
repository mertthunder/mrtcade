# ProGuard / R8 rules for mrtcade Android APK (Capacitor 9)

# Preserve Capacitor annotations & reflection metadata required at runtime
-keepattributes RuntimeVisibleAnnotations,AnnotationDefault,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable

# Keep all Capacitor plugins, plugin methods, and activity/permission callbacks
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin {
    public <init>(...);
}
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.annotation.PluginMethod <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.CapacitorPlugin <methods>;
}

# Explicitly keep mrtcade Android entrypoints & native plugin bridge
-keep class online.mrtcade.app.MainActivity { *; }
-keep class online.mrtcade.app.MrtcadeAndroidPlugin { *; }
-keep class online.mrtcade.app.MrtcadeTransferService { *; }
-keep class com.getcapacitor.** { *; }

# Keep WebView JavaScript interfaces
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
