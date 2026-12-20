package online.mrtcade.app;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.provider.DocumentsContract;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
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
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(name = "MrtcadeAndroid")
public class MrtcadeAndroidPlugin extends Plugin {
    private static String pendingGameId = "";
    private static long pendingLaunchMs = 0L;
    private static MrtcadeAndroidPlugin instance;

    private static final String[][] EMULATORS = new String[][] {
        {"nethersx2", "NetherSX2 / AetherSX2", "ps2", "xyz.aethersx2.android", "https://github.com/Trixarian/NetherSX2-patch"},
        {"ppsspp", "PPSSPP", "psp", "org.ppsspp.ppsspp", "https://play.google.com/store/apps/details?id=org.ppsspp.ppsspp"},
        {"ppsspp-gold", "PPSSPP Gold", "psp", "org.ppsspp.ppssppgold", "https://play.google.com/store/apps/details?id=org.ppsspp.ppssppgold"},
        {"dolphin", "Dolphin (GC / Wii)", "gc,wii", "org.dolphinemu.dolphinemu", "https://play.google.com/store/apps/details?id=org.dolphinemu.dolphinemu"},
        {"dolphin-hh", "Dolphin Handheld", "gc,wii", "org.dolphinemu.dolphinemu.handheld", "https://dolphin-emu.org/download/"},
        {"duckstation", "DuckStation (PS1)", "ps1_ext", "com.github.stenzek.duckstation", "https://play.google.com/store/apps/details?id=com.github.stenzek.duckstation"},
        {"retroarch64", "RetroArch (64-bit)", "nes,snes,gba,sega,ps1_ext,n64,nds,dc", "com.retroarch.aarch64", "https://www.retroarch.com/"},
        {"retroarch", "RetroArch", "nes,snes,gba,sega,ps1_ext,n64,nds,dc", "com.retroarch", "https://www.retroarch.com/"},
        {"azahar", "Azahar (3DS)", "3ds", "org.azahar_emu.azahar", "https://github.com/azahar-emu/azahar"},
        {"lime3ds", "Lime3DS", "3ds", "io.github.lime3ds.android", "https://github.com/Lime3DS/Lime3DS"},
        {"citra", "Citra (3DS)", "3ds", "org.citra.citra_emu", "https://github.com/citra-emu"},
        {"melonds", "melonDS (NDS)", "nds", "me.magnum.melonds", "https://play.google.com/store/apps/details?id=me.magnum.melonds"},
        {"drastic", "DraStic (NDS)", "nds", "com.dsemu.drastic", "https://play.google.com/store/apps/details?id=com.dsemu.drastic"},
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

    public static void onHostResume() {
        if (instance == null || pendingGameId.isEmpty() || pendingLaunchMs <= 0L) return;
        long elapsedSec = Math.max(0L, (System.currentTimeMillis() - pendingLaunchMs) / 1000L);
        String gid = pendingGameId;
        pendingGameId = "";
        pendingLaunchMs = 0L;
        if (elapsedSec > 0L) {
            JSObject ev = new JSObject();
            ev.put("gameId", gid);
            ev.put("elapsedSec", elapsedSec);
            instance.notifyListeners("stationReturn", ev, false);
        }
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
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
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
        try {
            Uri romUri = Uri.parse(romUriStr);
            Intent intent;
            if ("xyz.aethersx2.android".equals(pkg)) {
                intent = new Intent(Intent.ACTION_MAIN);
                intent.setClassName(pkg, pkg + ".EmulationActivity");
                intent.putExtra("bootPath", romUriStr);
            } else if ("org.dolphinemu.dolphinemu".equals(pkg) || "org.dolphinemu.dolphinemu.handheld".equals(pkg)) {
                intent = new Intent(Intent.ACTION_MAIN);
                intent.setClassName(pkg, "org.dolphinemu.dolphinemu.ui.main.MainActivity");
                intent.putExtra("AutoStartFile", romUriStr);
            } else if ("com.github.stenzek.duckstation".equals(pkg)) {
                intent = new Intent(Intent.ACTION_MAIN);
                intent.setClassName(pkg, pkg + ".EmulationActivity");
                intent.putExtra("bootPath", romUriStr);
            } else if ("com.retroarch".equals(pkg) || "com.retroarch.aarch64".equals(pkg)) {
                intent = new Intent(Intent.ACTION_MAIN);
                intent.setClassName(pkg, "com.retroarch.browser.retroactivity.RetroActivityFuture");
                intent.putExtra("ROM", romUriStr);
                if (!corePath.isEmpty()) intent.putExtra("LIBRETRO", corePath);
            } else if ("org.ppsspp.ppsspp".equals(pkg) || "org.ppsspp.ppssppgold".equals(pkg)) {
                intent = new Intent(Intent.ACTION_VIEW);
                intent.setClassName(pkg, "org.ppsspp.ppsspp.PpssppActivity");
                intent.setData(romUri);
            } else {
                intent = new Intent(Intent.ACTION_VIEW);
                intent.setPackage(pkg);
                intent.setData(romUri);
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            pendingGameId = gameId;
            pendingLaunchMs = System.currentTimeMillis();
            getContext().startActivity(intent);
            JSObject r = new JSObject();
            r.put("ok", true);
            call.resolve(r);
        } catch (Exception e) {
            JSObject r = new JSObject();
            r.put("ok", false);
            r.put("error", e.getMessage() != null ? e.getMessage() : "Could not launch emulator.");
            call.resolve(r);
        }
    }

    @PluginMethod
    public void setScreenPreferences(PluginCall call) {
        String orientation = call.getString("orientationMode", "auto-landscape");
        boolean keepOn = Boolean.TRUE.equals(call.getBoolean("keepScreenOn", true));
        boolean immersive = Boolean.TRUE.equals(call.getBoolean("immersiveBars", true));
        Activity act = getActivity();
        if (act == null) { call.resolve(); return; }
        act.runOnUiThread(() -> {
            if ("landscape".equals(orientation)) {
                act.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            } else {
                act.setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            }
            if (keepOn) act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(act.getWindow(), act.getWindow().getDecorView());
            if (ctrl != null) {
                if (immersive) {
                    ctrl.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    ctrl.hide(WindowInsetsCompat.Type.systemBars());
                } else {
                    ctrl.show(WindowInsetsCompat.Type.systemBars());
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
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
                    if (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) netType = "wifi";
                    else if (nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) netType = "cellular";
                }
            }
        } catch (Exception ignored) {}
        String verName = "3.0.0";
        long verCode = 300;
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            verName = pi.versionName != null ? pi.versionName : "3.0.0";
            verCode = Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode;
        } catch (Exception ignored) {}
        ret.put("batteryPct", batPct);
        ret.put("charging", charging);
        ret.put("networkType", netType);
        ret.put("versionName", verName);
        ret.put("versionCode", verCode);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAndInstallApk(PluginCall call) {
        String urlStr = call.getString("url", "");
        if (urlStr.isEmpty()) {
            JSObject r = new JSObject(); r.put("ok", false); r.put("error", "Missing APK URL"); call.resolve(r); return;
        }
        new Thread(() -> {
            try {
                URL url = new URL(urlStr);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.connect();
                int total = conn.getContentLength();
                File outFile = new File(getContext().getCacheDir(), "mrtcade-update.apk");
                try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buf = new byte[16384];
                    int read;
                    long done = 0;
                    int lastPct = -1;
                    while ((read = in.read(buf)) != -1) {
                        out.write(buf, 0, read);
                        done += read;
                        if (total > 0) {
                            int pct = (int) ((done * 100L) / total);
                            if (pct >= lastPct + 4) {
                                lastPct = pct;
                                JSObject p = new JSObject(); p.put("percent", pct);
                                notifyListeners("apkDownloadProgress", p, false);
                            }
                        }
                    }
                }
                Uri apkUri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", outFile);
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getContext().startActivity(install);
                JSObject r = new JSObject(); r.put("ok", true); call.resolve(r);
            } catch (Exception e) {
                JSObject r = new JSObject(); r.put("ok", false); r.put("error", e.getMessage()); call.resolve(r);
            }
        }).start();
    }
}
