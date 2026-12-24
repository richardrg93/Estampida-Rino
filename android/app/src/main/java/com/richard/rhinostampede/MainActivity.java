package com.richard.rhinostampede;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

public class MainActivity extends BridgeActivity {
    private static final String CAP_PREFS_NAME = "CapWebViewSettings";
    private static final String CAP_SERVER_PATH = "serverBasePath";
    private static final String OTA_PREFS_NAME = "RhinoOtaPrefs";
    private static final String OTA_KEY_CODE = "otaVersionCode";
    private static final String OTA_KEY_NAME = "otaVersionName";
    private static final String OTA_KEY_PATH = "otaBundlePath";

    private final AtomicBoolean isDownloadingUpdate = new AtomicBoolean(false);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Keep screen awake during runs
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Enable edge-to-edge immersive fullscreen
        applyImmersiveFullscreen();

        // Expose native version, OTA web updater, and APK installer bridge to WebView JS
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new UpdaterBridge(), "RhinoUpdater");
        }

        // Forward Android physical/gesture Back button to web app (pause/close modal)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView wv = getBridge() != null ? getBridge().getWebView() : null;
                if (wv == null) {
                    finish();
                    return;
                }
                wv.evaluateJavascript(
                    "(function(){var e=new CustomEvent('android-back',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented?'1':'0';})()",
                    value -> {
                        if (!"\"1\"".equals(value)) {
                            finish();
                        }
                    }
                );
            }
        });
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveFullscreen();
        }
    }

    private void applyImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void dispatchUpdateStatus(String status, int progress, String message) {
        final String safeMsg = message == null ? "" : message
            .replace("\\", "\\\\")
            .replace("'", "\\'")
            .replace("\n", " ");
        runOnUiThread(() -> {
            WebView wv = getBridge() != null ? getBridge().getWebView() : null;
            if (wv != null) {
                String js = "window.dispatchEvent(new CustomEvent('rhino-update-status',{detail:{status:'"
                    + status + "',progress:" + progress + ",message:'" + safeMsg + "'}}));";
                wv.evaluateJavascript(js, null);
            }
        });
    }

    private HttpURLConnection openWithRedirects(String urlStr) throws Exception {
        String current = urlStr;
        for (int redirects = 0; redirects < 6; redirects++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("User-Agent", "EstampidaRino-Android");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == HttpURLConnection.HTTP_SEE_OTHER
                || code == 307
                || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) {
                    throw new Exception("Redirección sin destino");
                }
                current = loc;
                continue;
            }
            if (code >= 400) {
                conn.disconnect();
                throw new Exception("Error HTTP " + code);
            }
            return conn;
        }
        throw new Exception("Demasiadas redirecciones");
    }

    private void deleteRecursively(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) {
                    deleteRecursively(c);
                }
            }
        }
        f.delete();
    }

    private void unzipSafely(File zipFile, File destDir) throws Exception {
        String destCanonical = destDir.getCanonicalPath() + File.separator;
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            byte[] buf = new byte[16384];
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                File outFile = new File(destDir, entry.getName());
                String outCanonical = outFile.getCanonicalPath();
                if (!outCanonical.startsWith(destCanonical)) {
                    throw new SecurityException("Entrada ZIP inválida");
                }
                if (entry.isDirectory()) {
                    outFile.mkdirs();
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists()) {
                        parent.mkdirs();
                    }
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        int n;
                        while ((n = zis.read(buf)) != -1) {
                            fos.write(buf, 0, n);
                        }
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private void launchApkInstaller(File apkFile) {
        Uri apkUri = FileProvider.getUriForFile(
            this,
            getPackageName() + ".fileprovider",
            apkFile
        );
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(intent);
    }

    private int getApkVersionCode() {
        try {
            PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return (int) pInfo.getLongVersionCode();
            }
            return pInfo.versionCode;
        } catch (Exception e) {
            return 1;
        }
    }

    private String getApkVersionName() {
        try {
            PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
            return pInfo.versionName != null ? pInfo.versionName : "1.0.0";
        } catch (Exception e) {
            return "1.0.0";
        }
    }

    private boolean isActiveOtaBundleValid() {
        SharedPreferences ota = getSharedPreferences(OTA_PREFS_NAME, Activity.MODE_PRIVATE);
        int otaCode = ota.getInt(OTA_KEY_CODE, 0);
        String otaPath = ota.getString(OTA_KEY_PATH, null);
        if (otaCode <= getApkVersionCode() || otaPath == null || otaPath.isEmpty()) {
            return false;
        }
        String currentBase = getBridge() != null ? getBridge().getServerBasePath() : null;
        return otaPath.equals(currentBase) && new File(otaPath, "index.html").exists();
    }

    private class UpdaterBridge {
        @JavascriptInterface
        public boolean supportsWebOta() {
            return true;
        }

        @JavascriptInterface
        public String resolveLatestTag() {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(
                    "https://github.com/richardrg93/Estampida-Rino/releases/latest"
                ).openConnection();
                conn.setRequestMethod("HEAD");
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                conn.setRequestProperty("User-Agent", "EstampidaRino-Android");
                int code = conn.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = conn.getHeaderField("Location");
                    if (loc != null && loc.contains("/tag/")) {
                        return loc.substring(loc.lastIndexOf("/tag/") + 5).trim();
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
            return "";
        }

        @JavascriptInterface
        public int getVersionCode() {
            if (isActiveOtaBundleValid()) {
                SharedPreferences ota = getSharedPreferences(OTA_PREFS_NAME, Activity.MODE_PRIVATE);
                return ota.getInt(OTA_KEY_CODE, getApkVersionCode());
            }
            return getApkVersionCode();
        }

        @JavascriptInterface
        public String getVersionName() {
            if (isActiveOtaBundleValid()) {
                SharedPreferences ota = getSharedPreferences(OTA_PREFS_NAME, Activity.MODE_PRIVATE);
                return ota.getString(OTA_KEY_NAME, getApkVersionName());
            }
            return getApkVersionName();
        }

        @JavascriptInterface
        public void applyWebUpdate(final String zipUrl, final int targetVersionCode, final String targetVersionName) {
            if (zipUrl == null || !zipUrl.startsWith("https://")) {
                dispatchUpdateStatus("error", 0, "URL de paquete inválida");
                return;
            }
            if (!isDownloadingUpdate.compareAndSet(false, true)) {
                return;
            }

            dispatchUpdateStatus("downloading", 0, "Actualizando automáticamente...");
            new Thread(() -> {
                HttpURLConnection conn = null;
                File tmpZip = new File(getCacheDir(), "web-bundle-update.zip");
                File bundlesRoot = new File(getFilesDir(), "ota_bundles");
                File stagingDir = new File(bundlesRoot, "v" + targetVersionCode + "_tmp");
                File finalDir = new File(bundlesRoot, "v" + targetVersionCode);
                try {
                    if (!bundlesRoot.exists()) bundlesRoot.mkdirs();
                    if (tmpZip.exists()) tmpZip.delete();
                    deleteRecursively(stagingDir);
                    stagingDir.mkdirs();

                    conn = openWithRedirects(zipUrl);
                    long totalBytes = conn.getContentLengthLong();
                    try (InputStream in = conn.getInputStream();
                         FileOutputStream out = new FileOutputStream(tmpZip)) {
                        byte[] buf = new byte[16384];
                        long downloaded = 0;
                        int lastPct = -1;
                        int read;
                        while ((read = in.read(buf)) != -1) {
                            out.write(buf, 0, read);
                            downloaded += read;
                            if (totalBytes > 0) {
                                int pct = (int) Math.min(88, (downloaded * 88L) / totalBytes);
                                if (pct != lastPct) {
                                    lastPct = pct;
                                    dispatchUpdateStatus("downloading", pct, "Actualizando v" + targetVersionName + "...");
                                }
                            }
                        }
                        out.flush();
                    }

                    dispatchUpdateStatus("downloading", 92, "Aplicando actualización...");
                    unzipSafely(tmpZip, stagingDir);
                    tmpZip.delete();

                    File indexHtml = new File(stagingDir, "index.html");
                    if (!indexHtml.exists() || indexHtml.length() < 80) {
                        throw new Exception("Paquete web incompleto");
                    }

                    deleteRecursively(finalDir);
                    if (!stagingDir.renameTo(finalDir)) {
                        throw new Exception("No se pudo activar la nueva versión");
                    }

                    // Persist path for Capacitor on future offline startups
                    SharedPreferences capPrefs = getSharedPreferences(CAP_PREFS_NAME, Activity.MODE_PRIVATE);
                    capPrefs.edit().putString(CAP_SERVER_PATH, finalDir.getAbsolutePath()).apply();

                    SharedPreferences otaPrefs = getSharedPreferences(OTA_PREFS_NAME, Activity.MODE_PRIVATE);
                    otaPrefs.edit()
                        .putInt(OTA_KEY_CODE, targetVersionCode)
                        .putString(OTA_KEY_NAME, targetVersionName)
                        .putString(OTA_KEY_PATH, finalDir.getAbsolutePath())
                        .apply();

                    // Remove stale old OTA bundles to save storage
                    File[] oldDirs = bundlesRoot.listFiles();
                    if (oldDirs != null) {
                        for (File d : oldDirs) {
                            if (!d.getAbsolutePath().equals(finalDir.getAbsolutePath())) {
                                deleteRecursively(d);
                            }
                        }
                    }

                    dispatchUpdateStatus("reloading", 100, "¡Listo! Reiniciando juego...");
                    runOnUiThread(() -> {
                        if (getBridge() != null) {
                            getBridge().setServerBasePath(finalDir.getAbsolutePath());
                        }
                    });
                } catch (Exception e) {
                    deleteRecursively(stagingDir);
                    if (tmpZip.exists()) tmpZip.delete();
                    dispatchUpdateStatus("error", 0, "No se pudo actualizar: " + e.getMessage());
                } finally {
                    if (conn != null) conn.disconnect();
                    isDownloadingUpdate.set(false);
                }
            }).start();
        }

        @JavascriptInterface
        public void downloadAndInstall(final String apkUrl) {
            if (apkUrl == null || !apkUrl.startsWith("https://")) {
                dispatchUpdateStatus("error", 0, "URL de descarga inválida");
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getPackageManager().canRequestPackageInstalls()) {
                dispatchUpdateStatus(
                    "permission",
                    0,
                    "Activa 'Permitir desde esta fuente' y vuelve a tocar Actualizar"
                );
                runOnUiThread(() -> {
                    Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                    );
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(permIntent);
                });
                return;
            }

            if (!isDownloadingUpdate.compareAndSet(false, true)) {
                return;
            }

            dispatchUpdateStatus("downloading", 0, "Conectando...");
            new Thread(() -> {
                HttpURLConnection conn = null;
                try {
                    conn = openWithRedirects(apkUrl);
                    long totalBytes = conn.getContentLengthLong();
                    File apkFile = new File(getCacheDir(), "estampida-rino-update.apk");
                    if (apkFile.exists()) {
                        apkFile.delete();
                    }

                    try (InputStream in = conn.getInputStream();
                         FileOutputStream out = new FileOutputStream(apkFile)) {
                        byte[] buf = new byte[16384];
                        long downloaded = 0;
                        int lastPct = -1;
                        int read;
                        while ((read = in.read(buf)) != -1) {
                            out.write(buf, 0, read);
                            downloaded += read;
                            if (totalBytes > 0) {
                                int pct = (int) Math.min(99, (downloaded * 100L) / totalBytes);
                                if (pct != lastPct) {
                                    lastPct = pct;
                                    dispatchUpdateStatus("downloading", pct, "Descargando...");
                                }
                            }
                        }
                        out.flush();
                    }

                    dispatchUpdateStatus("installing", 100, "Abriendo instalador...");
                    runOnUiThread(() -> {
                        try {
                            launchApkInstaller(apkFile);
                        } catch (Exception e) {
                            dispatchUpdateStatus("error", 0, "No se pudo abrir el instalador");
                        }
                    });
                } catch (Exception e) {
                    dispatchUpdateStatus("error", 0, "Error de descarga: " + e.getMessage());
                } finally {
                    if (conn != null) conn.disconnect();
                    isDownloadingUpdate.set(false);
                }
            }).start();
        }
    }
}
