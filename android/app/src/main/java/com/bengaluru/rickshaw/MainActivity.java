package com.bengaluru.rickshaw;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.BridgeActivity;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private String pendingBackupContent = null;
    private ActivityResultLauncher<Intent> saveBackupLauncher;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        saveBackupLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                String content = pendingBackupContent;
                pendingBackupContent = null;
                if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
                    notifyBackupResult(false, true, null);
                    return;
                }
                Uri uri = result.getData().getData();
                if (content == null) {
                    notifyBackupResult(false, false, "Backup content was empty.");
                    return;
                }
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out == null) {
                        notifyBackupResult(false, false, "Could not open destination file.");
                        return;
                    }
                    out.write(content.getBytes(StandardCharsets.UTF_8));
                    out.flush();
                    notifyBackupResult(true, false, null);
                } catch (Exception e) {
                    String msg = e.getMessage() != null ? e.getMessage() : "Failed to write backup file.";
                    notifyBackupResult(false, false, msg);
                }
            }
        );

        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            webView.addJavascriptInterface(new AndroidBackupBridge(), "AndroidBackup");
        }

        hideSystemUI();
    }

    private void notifyBackupResult(boolean ok, boolean cancelled, String error) {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        String safeError = error == null ? "null" : JSONObject.quote(error);
        String js = "if (window.__onAndroidBackupResult) window.__onAndroidBackupResult("
            + ok + "," + cancelled + "," + safeError + ");";
        runOnUiThread(() -> getBridge().getWebView().evaluateJavascript(js, null));
    }

    private final class AndroidBackupBridge {
        @JavascriptInterface
        public void saveFile(String fileName, String jsonContent) {
            runOnUiThread(() -> {
                try {
                    String safeName = (fileName != null && !fileName.trim().isEmpty())
                        ? fileName.trim()
                        : "rapid-taxi-backup.json";
                    pendingBackupContent = jsonContent != null ? jsonContent : "{}";
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("application/json");
                    intent.putExtra(Intent.EXTRA_TITLE, safeName);
                    saveBackupLauncher.launch(intent);
                } catch (Exception e) {
                    pendingBackupContent = null;
                    String msg = e.getMessage() != null ? e.getMessage() : "Could not open file saver.";
                    notifyBackupResult(false, false, msg);
                }
            });
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUI();
        }
    }

    private void hideSystemUI() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            View decorView = getWindow().getDecorView();
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
        }
    }
}
