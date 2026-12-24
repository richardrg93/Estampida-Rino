package com.richard.rhinostampede;

import android.content.Intent;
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
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends BridgeActivity {
    private final AtomicBoolean isDownloadingUpdate = new AtomicBoolean(false);

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Keep screen awake during runs
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Enable edge-to-edge immersive fullscreen
        applyImmersiveFullscreen();

        // Expose native version & APK updater bridge to WebView JS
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

    private class UpdaterBridge {
        @JavascriptInterface
        public int getVersionCode() {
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

        @JavascriptInterface
        public String getVersionName() {
            try {
                PackageInfo pInfo = getPackageManager().getPackageInfo(getPackageName(), 0);
                return pInfo.versionName != null ? pInfo.versionName : "1.0.0";
            } catch (Exception e) {
                return "1.0.0";
            }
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
