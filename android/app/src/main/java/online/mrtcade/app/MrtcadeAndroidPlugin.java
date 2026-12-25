package online.mrtcade.app;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.Settings;
import android.view.InputDevice;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(name = "MrtcadeAndroid")
public class MrtcadeAndroidPlugin extends Plugin {
    private static final String PREFS_NAME = "mrtcade_android_state";
    private static final String KEY_PENDING_GAME_ID = "pending_game_id";
    private static final String KEY_PENDING_LAUNCH_MS = "pending_launch_ms";
    private static final long MAX_TRACKABLE_SESSION_SEC = 86400L;

    private static volatile String pendingGameId = "";
    private static volatile long pendingLaunchMs = 0L;
    private static volatile boolean hostPausedSinceLaunch = false;
    private static volatile boolean immersiveBarsEnabled = true;
    private static volatile JSObject pendingDeepLink = null;
    private static volatile MrtcadeAndroidPlugin instance;

    private AudioFocusRequest activeAudioFocusRequest = null;

    private static final String[][] EMULATORS = new String[][] {
        {"nethersx2", "NetherSX2 / AetherSX2", "ps2", "xyz.aethersx2.android", "https://github.com/Trixarian/NetherSX2-patch"},
        {"nethersx2-standalone", "NetherSX2 (Standalone)", "ps2", "xyz.nethersx2.android", "https://github.com/Trixarian/NetherSX2-patch"},
        {"ppsspp", "PPSSPP", "psp", "org.ppsspp.ppsspp", "https://play.google.com/store/apps/details?id=org.ppsspp.ppsspp"},
        {"ppsspp-gold", "PPSSPP Gold", "psp", "org.ppsspp.ppssppgold", "https://play.google.com/store/apps/details?id=org.ppsspp.ppssppgold"},
        {"dolphin", "Dolphin (GC / Wii)", "gc,wii", "org.dolphinemu.dolphinemu", "https://play.google.com/store/apps/details?id=org.dolphinemu.dolphinemu"},
        {"dolphin-hh", "Dolphin Handheld", "gc,wii", "org.dolphinemu.dolphinemu.handheld", "https://dolphin-emu.org/download/"},
        {"duckstation", "DuckStation (PS1)", "ps1_ext", "com.github.stenzek.duckstation", "https://play.google.com/store/apps/details?id=com.github.stenzek.duckstation"},
        {"retroarch64", "RetroArch (64-bit)", "nes,snes,gba,sega,ps1_ext,n64,nds,dc", "com.retroarch.aarch64", "https://www.retroarch.com/"},
        {"retroarch", "RetroArch", "nes,snes,gba,sega,ps1_ext,n64,nds,dc", "com.retroarch", "https://www.retroarch.com/"},
        {"lemuroid", "Lemuroid", "nes,snes,gba,sega,ps1_ext,n64,nds,psp", "com.swordfish.lemuroid", "https://play.google.com/store/apps/details?id=com.swordfish.lemuroid"},
        {"azahar", "Azahar (3DS)", "3ds", "org.azahar_emu.azahar", "https://github.com/azahar-emu/azahar"},
        {"lime3ds", "Lime3DS", "3ds", "io.github.lime3ds.android", "https://github.com/Lime3DS/Lime3DS"},
        {"citra", "Citra (3DS)", "3ds", "org.citra.citra_emu", "https://github.com/citra-emu"},
        {"melonds", "melonDS (NDS)", "nds", "me.magnum.melonds", "https://play.google.com/store/apps/details?id=me.magnum.melonds"},
        {"drastic", "DraStic (NDS)", "nds", "com.dsemu.drastic", "https://play.google.com/store/apps/details?id=com.dsemu.drastic"},
        {"cemu", "Cemu (Wii U)", "wiiu", "info.cemu.cemu", "https://github.com/SSimco/Cemu"},
        {"sudachi", "Sudachi (Switch)", "switch", "org.sudachi.sudachi_emu", "https://sudachi.emuplace.app/"},
        {"eden", "Eden (Switch)", "switch", "dev.eden.eden_emulator", "https://git.eden-emu.dev/"},
        {"yuzu", "Yuzu (Switch)", "switch", "org.yuzu.yuzu_emu", "https://github.com/yuzu-emu"},
        {"citron", "Citron (Switch)", "switch", "org.citron.citron_emu", "https://citron-emu.org/"},
        {"vita3k", "Vita3K (PS Vita)", "vita", "org.vita3k.emulator", "https://vita3k.org/"},
        {"m64plus", "M64Plus FZ (N64)", "n64", "org.mupen64plusae.v3.fzurita", "https://play.google.com/store/apps/details?id=org.mupen64plusae.v3.fzurita"},
        {"m64plus-pro", "M64Plus FZ Pro", "n64", "org.mupen64plusae.v3.fzurita.pro", "https://play.google.com/store/apps/details?id=org.mupen64plusae.v3.fzurita.pro"},
        {"redream", "Redream (Dreamcast)", "dc", "io.recompiled.redream", "https://play.google.com/store/apps/details?id=io.recompiled.redream"},
        {"flycast", "Flycast (Dreamcast)", "dc", "com.flycast.emulator", "https://play.google.com/store/apps/details?id=com.flycast.emulator"},
        {"pizzaboy", "Pizza Boy A Basic", "gba", "it.dbtecno.pizzaboygba", "https://play.google.com/store/apps/details?id=it.dbtecno.pizzaboygba"},
        {"pizzaboy-pro", "Pizza Boy A Pro", "gba", "it.dbtecno.pizzaboygbapro", "https://play.google.com/store/apps/details?id=it.dbtecno.pizzaboygbapro"},
        {"myboy", "My Boy! (GBA)", "gba", "com.fastemulator.gba", "https://play.google.com/store/apps/details?id=com.fastemulator.gba"}
    };

    @Override
    public void load() {
        super.load();
        instance = this;
    }

    public static boolean isImmersiveBarsEnabled() {
        return immersiveBarsEnabled;
    }

    public static void setPendingDeepLink(JSObject payload) {
        pendingDeepLink = payload;
    }

    public static JSObject peekPendingDeepLink() {
        return pendingDeepLink;
    }

    public static void notifyDeepLink(JSObject payload) {
        MrtcadeAndroidPlugin plugin = instance;
        if (plugin != null && payload != null) {
            plugin.notifyListeners("deepLink", payload, false);
        }
    }

    public static void onHostPause() {
        if (!pendingGameId.isEmpty() && pendingLaunchMs > 0L) {
            hostPausedSinceLaunch = true;
        }
    }

    public static void onHostResume() {
        MrtcadeAndroidPlugin plugin = instance;
        if (plugin == null || !hostPausedSinceLaunch || pendingGameId.isEmpty() || pendingLaunchMs <= 0L) return;
        long elapsedSec = computeClampedElapsedSec(pendingLaunchMs);
        String gid = pendingGameId;
        clearPendingSession(plugin.getContext());
        if (elapsedSec > 0L) {
            JSObject ev = new JSObject();
            ev.put("gameId", gid);
            ev.put("elapsedSec", elapsedSec);
            plugin.notifyListeners("stationReturn", ev, false);
        }
    }

    private static long computeClampedElapsedSec(long startMs) {
        if (startMs <= 0L) return 0L;
        long raw = (System.currentTimeMillis() - startMs) / 1000L;
        if (raw <= 0L) return 0L;
        return Math.min(raw, MAX_TRACKABLE_SESSION_SEC);
    }

    private static void savePendingSession(Context ctx, String gameId, long startMs) {
        pendingGameId = gameId != null ? gameId : "";
        pendingLaunchMs = startMs;
        hostPausedSinceLaunch = false;
        if (ctx == null) return;
        try {
            SharedPreferences sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit()
                .putString(KEY_PENDING_GAME_ID, pendingGameId)
                .putLong(KEY_PENDING_LAUNCH_MS, pendingLaunchMs)
                .apply();
        } catch (Exception ignored) {}
    }

    private static void clearPendingSession(Context ctx) {
        pendingGameId = "";
        pendingLaunchMs = 0L;
        hostPausedSinceLaunch = false;
        if (ctx == null) return;
        try {
            SharedPreferences sp = ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            sp.edit()
                .remove(KEY_PENDING_GAME_ID)
                .remove(KEY_PENDING_LAUNCH_MS)
                .apply();
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void consumePendingStationReturn(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            SharedPreferences sp = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String gid = sp.getString(KEY_PENDING_GAME_ID, "");
            long startMs = sp.getLong(KEY_PENDING_LAUNCH_MS, 0L);
            if (gid != null && !gid.isEmpty() && startMs > 0L && pendingLaunchMs == 0L) {
                long elapsedSec = computeClampedElapsedSec(startMs);
                clearPendingSession(getContext());
                ret.put("hasPending", elapsedSec > 0L);
                ret.put("gameId", gid);
                ret.put("elapsedSec", elapsedSec);
                call.resolve(ret);
                return;
            }
        } catch (Exception ignored) {}
        ret.put("hasPending", false);
        ret.put("gameId", "");
        ret.put("elapsedSec", 0L);
        call.resolve(ret);
    }

    @PluginMethod
    public void getPendingDeepLink(PluginCall call) {
        boolean clear = Boolean.TRUE.equals(call.getBoolean("clear", true));
        JSObject current = pendingDeepLink;
        if (clear) {
            pendingDeepLink = null;
        }
        JSObject ret = new JSObject();
        ret.put("hasLink", current != null);
        if (current != null) {
            ret.put("link", current);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void moveTaskToBack(PluginCall call) {
        Activity act = getActivity();
        if (act == null) {
            call.resolve();
            return;
        }
        act.runOnUiThread(() -> {
            try {
                act.moveTaskToBack(true);
            } catch (Exception ignored) {}
            call.resolve();
        });
    }

    @PluginMethod
    public void requestWebViewFocus(PluginCall call) {
        Activity act = getActivity();
        if (act == null) {
            call.resolve();
            return;
        }
        act.runOnUiThread(() -> {
            try {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null) {
                    webView.requestFocus();
                }
            } catch (Exception ignored) {}
            call.resolve();
        });
    }

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void getConnectedInputDevices(PluginCall call) {
        JSArray devices = new JSArray();
        try {
            int[] ids = InputDevice.getDeviceIds();
            for (int id : ids) {
                InputDevice dev = InputDevice.getDevice(id);
                if (dev == null || dev.isVirtual()) continue;
                int sources = dev.getSources();
                boolean isPad =
                    (sources & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
                        || (sources & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
                if (!isPad) continue;
                String name = dev.getName() != null ? dev.getName() : "";
                String lower = name.toLowerCase(Locale.ROOT);
                if (
                    lower.contains("fingerprint")
                        || lower.contains("uinput")
                        || lower.contains("sensor")
                        || lower.contains("gpio")
                        || lower.contains("touch")
                        || lower.contains("accel")
                        || lower.contains("gyro")
                ) {
                    continue;
                }
                JSObject o = new JSObject();
                o.put("id", id);
                o.put("name", name);
                o.put("vendorId", dev.getVendorId());
                o.put("productId", dev.getProductId());
                o.put("isExternal", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? dev.isExternal() : true);
                boolean hasVib = false;
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        hasVib = dev.getVibratorManager().getVibratorIds().length > 0;
                    } else {
                        hasVib = dev.getVibrator() != null && dev.getVibrator().hasVibrator();
                    }
                } catch (Exception ignored) {}
                o.put("hasVibrator", hasVib);
                devices.put(o);
            }
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("devices", devices);
        call.resolve(ret);
    }

    @PluginMethod
    public void setAudioFocus(PluginCall call) {
        boolean active = Boolean.TRUE.equals(call.getBoolean("active", true));
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                if (active) {
                    if (activeAudioFocusRequest == null) {
                        AudioAttributes attrs = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_GAME)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build();
                        activeAudioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(attrs)
                            .setAcceptsDelayedFocusGain(true)
                            .setOnAudioFocusChangeListener(focusChange -> {})
                            .build();
                    }
                    int result = am.requestAudioFocus(activeAudioFocusRequest);
                    JSObject ret = new JSObject();
                    ret.put("ok", result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED || result == AudioManager.AUDIOFOCUS_REQUEST_DELAYED);
                    call.resolve(ret);
                    return;
                } else {
                    if (activeAudioFocusRequest != null) {
                        am.abandonAudioFocusRequest(activeAudioFocusRequest);
                    }
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    call.resolve(ret);
                    return;
                }
            }
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("ok", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void detectEmulators(PluginCall call) {
        PackageManager pm = getContext().getPackageManager();
        JSArray arr = new JSArray();
        for (String[] row : EMULATORS) {
            boolean installed = false;
            String ver = "";
            try {
                PackageInfo info = pm.getPackageInfo(row[3], 0);
                installed = true;
                ver = info.versionName != null ? info.versionName : "";
            } catch (Exception ignored) {}
            JSObject o = new JSObject();
            o.put("id", row[0]);
            o.put("name", row[1]);
            o.put("systemIds", row[2]);
            o.put("packageName", row[3]);
            o.put("installed", installed);
            o.put("versionName", ver);
            o.put("storeUrl", row[4]);
            arr.put(o);
        }
        JSObject ret = new JSObject();
        ret.put("emulators", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void pickRomFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        startActivityForResult(call, intent, "onRomFolderPicked");
    }

    @ActivityCallback
    private void onRomFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("cancelled", true);
            call.resolve(ret);
            return;
        }
        Uri treeUri = result.getData().getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(
                treeUri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            );
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("treeUri", treeUri.toString());
        ret.put("displayName", treeUri.getLastPathSegment() != null ? treeUri.getLastPathSegment() : "ROMs");
        call.resolve(ret);
    }

    @PluginMethod
    public void scanRomFolder(PluginCall call) {
        String uriStr = call.getString("treeUri", "");
        String sysId = call.getString("systemId", "ps2");
        String extsRaw = call.getString("extensions", "");
        if (uriStr.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("games", new JSArray());
            call.resolve(ret);
            return;
        }
        Set<String> exts = new HashSet<>();
        for (String part : extsRaw.split(",")) {
            String clean = part.trim().toLowerCase(Locale.ROOT);
            if (!clean.isEmpty()) exts.add(clean.startsWith(".") ? clean : "." + clean);
        }
        JSArray out = new JSArray();
        try {
            Uri tree = Uri.parse(uriStr);
            String rootDocId = DocumentsContract.getTreeDocumentId(tree);
            scanTreeRecursive(tree, rootDocId, sysId, exts, 0, out);
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("games", out);
        call.resolve(ret);
    }

    private void scanTreeRecursive(Uri treeUri, String parentDocId, String sysId, Set<String> exts, int depth, JSArray out) {
        if (depth > 3 || out.length() >= 800) return;
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] proj = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE
        };
        try (Cursor c = getContext().getContentResolver().query(childrenUri, proj, null, null, null)) {
            if (c == null) return;
            while (c.moveToNext() && out.length() < 800) {
                String docId = c.getString(0);
                String name = c.getString(1) != null ? c.getString(1) : "";
                String mime = c.getString(2) != null ? c.getString(2) : "";
                long size = c.getLong(3);
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    scanTreeRecursive(treeUri, docId, sysId, exts, depth + 1, out);
                } else {
                    int dot = name.lastIndexOf('.');
                    String ext = dot >= 0 ? name.substring(dot).toLowerCase(Locale.ROOT) : "";
                    if (!exts.isEmpty() && !exts.contains(ext)) continue;
                    Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                    String title = dot > 0 ? name.substring(0, dot) : name;
                    JSObject g = new JSObject();
                    g.put("id", "and_" + Math.abs((sysId + "|" + docUri.toString()).hashCode()));
                    g.put("title", title);
                    g.put("system", sysId);
                    g.put("path", docUri.toString());
                    g.put("size", size);
                    g.put("coverPath", "");
                    out.put(g);
                }
            }
        } catch (Exception ignored) {}
    }

    private List<Intent> buildEmulatorIntents(String pkg, Uri romUri, String romUriStr, String corePath) {
        List<Intent> candidates = new ArrayList<>();

        if ("xyz.aethersx2.android".equals(pkg) || "xyz.nethersx2.android".equals(pkg)) {
            // Primary NetherSX2 / AetherSX2 launch intent
            Intent primary = new Intent(Intent.ACTION_MAIN);
            primary.setClassName(pkg, pkg + ".EmulationActivity");
            primary.putExtra("bootPath", romUriStr);
            candidates.add(primary);

            // Standalone NetherSX2 builds occasionally keep the AetherSX2 class name inside xyz.nethersx2.android
            if ("xyz.nethersx2.android".equals(pkg)) {
                Intent alt = new Intent(Intent.ACTION_MAIN);
                alt.setClassName(pkg, "xyz.aethersx2.android.EmulationActivity");
                alt.putExtra("bootPath", romUriStr);
                candidates.add(alt);
            }
        } else if ("org.dolphinemu.dolphinemu".equals(pkg) || "org.dolphinemu.dolphinemu.handheld".equals(pkg)) {
            Intent primary = new Intent(Intent.ACTION_MAIN);
            primary.setClassName(pkg, "org.dolphinemu.dolphinemu.ui.main.MainActivity");
            primary.putExtra("AutoStartFile", romUriStr);
            candidates.add(primary);
        } else if ("com.github.stenzek.duckstation".equals(pkg)) {
            Intent primary = new Intent(Intent.ACTION_MAIN);
            primary.setClassName(pkg, pkg + ".EmulationActivity");
            primary.putExtra("bootPath", romUriStr);
            candidates.add(primary);
        } else if ("com.retroarch".equals(pkg) || "com.retroarch.aarch64".equals(pkg)) {
            Intent primary = new Intent(Intent.ACTION_MAIN);
            primary.setClassName(pkg, "com.retroarch.browser.retroactivity.RetroActivityFuture");
            primary.putExtra("ROM", romUriStr);
            if (corePath != null && !corePath.isEmpty()) {
                primary.putExtra("LIBRETRO", corePath);
            }
            candidates.add(primary);
        } else if ("org.ppsspp.ppsspp".equals(pkg) || "org.ppsspp.ppssppgold".equals(pkg)) {
            Intent primary = new Intent(Intent.ACTION_VIEW);
            primary.setClassName(pkg, "org.ppsspp.ppsspp.PpssppActivity");
            primary.setData(romUri);
            candidates.add(primary);
        } else if ("org.azahar_emu.azahar".equals(pkg) || "io.github.lime3ds.android".equals(pkg) || "org.citra.citra_emu".equals(pkg)) {
            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
            viewIntent.setPackage(pkg);
            viewIntent.setData(romUri);
            viewIntent.putExtra("GamePath", romUriStr);
            candidates.add(viewIntent);
        } else if ("me.magnum.melonds".equals(pkg)) {
            Intent primary = new Intent(Intent.ACTION_VIEW);
            primary.setPackage(pkg);
            primary.setData(romUri);
            primary.putExtra("PATH", romUriStr);
            candidates.add(primary);
        }

        // Universal ACTION_VIEW fallback for any external Android emulator
        Intent fallbackView = new Intent(Intent.ACTION_VIEW);
        fallbackView.setPackage(pkg);
        fallbackView.setData(romUri);
        candidates.add(fallbackView);

        return candidates;
    }

    @PluginMethod
    public void launchEmulator(PluginCall call) {
        String pkg = call.getString("packageName", "");
        String romUriStr = call.getString("romUri", "");
        String corePath = call.getString("corePath", "");
        String gameId = call.getString("gameId", "");
        if (pkg.isEmpty() || romUriStr.isEmpty()) {
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("error", "Missing emulator package or ROM URI.");
            call.resolve(r);
            return;
        }

        Uri romUri = Uri.parse(romUriStr);
        boolean isContentUri = "content".equalsIgnoreCase(romUri.getScheme());
        if (isContentUri) {
            try {
                getContext().grantUriPermission(pkg, romUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception ignored) {}
        }

        List<Intent> candidates = buildEmulatorIntents(pkg, romUri, romUriStr, corePath);
        Exception lastError = null;
        for (Intent intent : candidates) {
            try {
                if (isContentUri) {
                    try {
                        intent.setClipData(ClipData.newRawUri("rom", romUri));
                    } catch (Exception ignored) {}
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                savePendingSession(getContext(), gameId, System.currentTimeMillis());
                getContext().startActivity(intent);
                JSObject r = new JSObject();
                r.put("ok", true);
                r.put("packageName", pkg);
                call.resolve(r);
                return;
            } catch (Exception e) {
                lastError = e;
                clearPendingSession(getContext());
            }
        }

        JSObject r = new JSObject();
        r.put("ok", false);
        r.put("error", lastError != null && lastError.getMessage() != null ? lastError.getMessage() : "Could not launch emulator.");
        call.resolve(r);
    }

    @PluginMethod
    public void setScreenPreferences(PluginCall call) {
        String orientation = call.getString("orientationMode", "auto-landscape");
        boolean keepOn = Boolean.TRUE.equals(call.getBoolean("keepScreenOn", true));
        boolean immersive = Boolean.TRUE.equals(call.getBoolean("immersiveBars", true));
        immersiveBarsEnabled = immersive;
        Activity act = getActivity();
        if (act == null) {
            call.resolve();
            return;
        }
        act.runOnUiThread(() -> {
            if ("landscape".equals(orientation)) {
                act.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            } else if ("portrait".equals(orientation)) {
                act.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT);
            } else if ("sensor".equals(orientation)) {
                act.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR);
            } else {
                act.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            }

            if (keepOn) {
                act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            } else {
                act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }

            if (act instanceof MainActivity) {
                ((MainActivity) act).applySystemBarsForOrientation(act.getResources().getConfiguration().orientation);
            } else {
                WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(act.getWindow(), act.getWindow().getDecorView());
                if (ctrl != null) {
                    if (immersive) {
                        ctrl.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                        ctrl.hide(WindowInsetsCompat.Type.systemBars());
                    } else {
                        ctrl.show(WindowInsetsCompat.Type.systemBars());
                    }
                }
            }

            View contentView = act.findViewById(android.R.id.content);
            if (contentView != null) {
                ViewCompat.requestApplyInsets(contentView);
            }
            call.resolve();
        });
    }

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void getDeviceInfo(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("apiLevel", Build.VERSION.SDK_INT);
        int batPct = -1;
        boolean charging = false;
        try {
            Intent bat = getContext().registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (bat != null) {
                int level = bat.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
                int scale = bat.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
                if (level >= 0 && scale > 0) batPct = Math.round((level * 100f) / scale);
                int status = bat.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL;
            }
        } catch (Exception ignored) {}

        String netType = "unknown";
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm != null && cm.getActiveNetwork() != null) {
                NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
                if (nc != null) {
                    if (nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) netType = "ethernet";
                    else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) netType = "wifi";
                    else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) netType = "cellular";
                }
            }
        } catch (Exception ignored) {}

        String verName = "3.3.0";
        long verCode = 330L;
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            verName = pi.versionName != null ? pi.versionName : "3.3.0";
            verCode = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception ignored) {}

        boolean isTablet = false;
        try {
            Configuration cfg = getContext().getResources().getConfiguration();
            isTablet = cfg.smallestScreenWidthDp >= 600;
        } catch (Exception ignored) {}

        boolean canInstall = true;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                canInstall = getContext().getPackageManager().canRequestPackageInstalls();
            }
        } catch (Exception ignored) {}

        ret.put("batteryPct", batPct);
        ret.put("charging", charging);
        ret.put("networkType", netType);
        ret.put("versionName", verName);
        ret.put("versionCode", verCode);
        ret.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
        ret.put("model", Build.MODEL != null ? Build.MODEL : "");
        ret.put("isTablet", isTablet);
        ret.put("canInstallPackages", canInstall);
        call.resolve(ret);
    }

    @PluginMethod
    public void vibrateGamepad(PluginCall call) {
        double strong = call.getDouble("strong", 0.7);
        double weak = call.getDouble("weak", 0.4);
        int durationMs = Math.max(15, Math.min(2000, call.getInt("durationMs", 120)));
        int amp = Math.max(1, Math.min(255, (int) Math.round(Math.max(strong, weak) * 255.0)));
        boolean didVibrate = false;
        try {
            int[] ids = InputDevice.getDeviceIds();
            for (int id : ids) {
                InputDevice dev = InputDevice.getDevice(id);
                if (dev == null) continue;
                int src = dev.getSources();
                boolean isPad = (src & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
                    || (src & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
                if (!isPad) continue;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    android.os.VibratorManager vm = dev.getVibratorManager();
                    if (vm != null && vm.getVibratorIds().length > 0) {
                        android.os.Vibrator v = vm.getDefaultVibrator();
                        if (v.hasVibrator()) {
                            v.vibrate(android.os.VibrationEffect.createOneShot(durationMs, amp));
                            didVibrate = true;
                        }
                    }
                } else {
                    android.os.Vibrator v = dev.getVibrator();
                    if (v != null && v.hasVibrator()) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            v.vibrate(android.os.VibrationEffect.createOneShot(durationMs, amp));
                        } else {
                            v.vibrate(durationMs);
                        }
                        didVibrate = true;
                    }
                }
            }
        } catch (Exception ignored) {}
        if (!didVibrate) {
            try {
                android.os.Vibrator dv = (android.os.Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
                if (dv != null && dv.hasVibrator()) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        dv.vibrate(android.os.VibrationEffect.createOneShot(durationMs, amp));
                    } else {
                        dv.vibrate(durationMs);
                    }
                    didVibrate = true;
                }
            } catch (Exception ignored) {}
        }
        JSObject r = new JSObject();
        r.put("ok", didVibrate);
        call.resolve(r);
    }

    @PluginMethod
    public void setTransferService(PluginCall call) {
        boolean active = call.getBoolean("active", false);
        String title = call.getString("title", "mrtcade Active");
        String text = call.getString("text", "Transfer / Remote Play running in background.");
        try {
            Intent svc = new Intent(getContext(), MrtcadeTransferService.class);
            if (active) {
                svc.putExtra(MrtcadeTransferService.EXTRA_TITLE, title);
                svc.putExtra(MrtcadeTransferService.EXTRA_TEXT, text);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    getContext().startForegroundService(svc);
                } else {
                    getContext().startService(svc);
                }
            } else {
                getContext().stopService(svc);
            }
            JSObject r = new JSObject();
            r.put("ok", true);
            r.put("active", active);
            call.resolve(r);
        } catch (Exception e) {
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("error", e.getMessage());
            call.resolve(r);
        }
    }

    @PluginMethod
    public void isAndroidTvOrHandheld(PluginCall call) {
        boolean isTv = false;
        boolean hasExternalPad = false;
        try {
            int uiMode = getContext().getResources().getConfiguration().uiMode & Configuration.UI_MODE_TYPE_MASK;
            isTv = (uiMode == Configuration.UI_MODE_TYPE_TELEVISION);
            int[] ids = InputDevice.getDeviceIds();
            for (int id : ids) {
                InputDevice dev = InputDevice.getDevice(id);
                if (dev == null) continue;
                int src = dev.getSources();
                if ((src & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD) {
                    hasExternalPad = true;
                    break;
                }
            }
        } catch (Exception ignored) {}
        JSObject r = new JSObject();
        r.put("isTv", isTv);
        r.put("hasGamepad", hasExternalPad);
        call.resolve(r);
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String urlStr = call.getString("url", "");
        if (urlStr == null || urlStr.isEmpty()) {
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("error", "Missing APK URL");
            call.resolve(r);
            return;
        }
        if (!urlStr.toLowerCase(Locale.ROOT).startsWith("https://")) {
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("error", "Only HTTPS APK downloads are allowed.");
            call.resolve(r);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                if (!getContext().getPackageManager().canRequestPackageInstalls()) {
                    Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getContext().getPackageName())
                    );
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(permIntent);
                    JSObject r = new JSObject();
                    r.put("ok", false);
                    r.put("needsInstallPermission", true);
                    r.put("error", "Enable 'Install unknown apps' for mrtcade, then tap Update again.");
                    call.resolve(r);
                    return;
                }
            } catch (Exception ignored) {}
        }

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                String currentUrl = urlStr;
                int redirects = 0;
                while (true) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "mrtcade-android/3.3.0");
                    conn.connect();
                    int code = conn.getResponseCode();
                    if (
                        code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308
                    ) {
                        if (++redirects > 5) {
                            throw new IllegalStateException("Too many redirects while downloading APK.");
                        }
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || !loc.toLowerCase(Locale.ROOT).startsWith("https://")) {
                            throw new IllegalStateException("Invalid HTTPS redirect target.");
                        }
                        currentUrl = loc;
                        continue;
                    }
                    if (code != HttpURLConnection.HTTP_OK) {
                        throw new IllegalStateException("APK download failed with HTTP " + code);
                    }
                    break;
                }

                long total = conn.getContentLengthLong();
                File outFile = new File(getContext().getCacheDir(), "mrtcade-update.apk");
                byte[] header = new byte[4];
                int headerRead = 0;
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[16384];
                    int read;
                    long done = 0L;
                    int lastPct = -1;
                    while ((read = in.read(buf)) != -1) {
                        if (headerRead < 4) {
                            int toCopy = Math.min(4 - headerRead, read);
                            System.arraycopy(buf, 0, header, headerRead, toCopy);
                            headerRead += toCopy;
                        }
                        out.write(buf, 0, read);
                        done += read;
                        if (total > 0L) {
                            int pct = (int) Math.min(100L, (done * 100L) / total);
                            if (pct >= lastPct + 4 || pct == 100) {
                                lastPct = pct;
                                JSObject p = new JSObject();
                                p.put("percent", pct);
                                notifyListeners("apkDownloadProgress", p, false);
                            }
                        }
                    }
                }

                // Sanity-check ZIP / APK magic header ("PK\x03\x04")
                if (headerRead < 4 || header[0] != 0x50 || header[1] != 0x4B) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                    throw new IllegalStateException("Downloaded file is not a valid APK archive.");
                }

                Uri apkUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    outFile
                );
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getContext().startActivity(install);
                JSObject r = new JSObject();
                r.put("ok", true);
                call.resolve(r);
            } catch (Exception e) {
                JSObject r = new JSObject();
                r.put("ok", false);
                r.put("error", e.getMessage() != null ? e.getMessage() : "APK download failed");
                call.resolve(r);
            } finally {
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {}
                }
            }
        }).start();
    }
}
